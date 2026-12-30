import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import jpeg from 'jpeg-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiRouter } from '../server/api/routes';
import {
  analyzeImageTrust,
  injectJpegMetadataSegments,
} from '../server/trust/imageTrustAnalyzer';
import { verifyAuditChain } from '../server/trust/auditChain';
import {
  ensureDemoDatasetLoaded,
  resetDemoDataset,
  seedCompleteDemoDataset,
} from '../server/demo/demoSeedEngine';
import { issueDemoSessionToken } from '../server/demo/demoSession';

function makeNaturalJpeg(width = 320, height = 240, cloneRegion = false): Buffer {
  const data = Buffer.alloc(width * height * 4);
  // Natural varied gradient + pseudo-random grain so patches are non-repetitive unless cloneRegion=true
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const baseR = Math.round(90 + (x / width) * 90 + (rand() - 0.5) * 18);
      const baseG = Math.round(105 + (y / height) * 75 + (rand() - 0.5) * 18);
      const baseB = Math.round(115 + ((x + y) / (width + height)) * 60 + (rand() - 0.5) * 18);
      data[idx] = Math.max(0, Math.min(255, baseR));
      data[idx + 1] = Math.max(0, Math.min(255, baseG));
      data[idx + 2] = Math.max(0, Math.min(255, baseB));
      data[idx + 3] = 255;
    }
  }

  if (cloneRegion) {
    // Stamp a highly textured patch aligned to the 256x192 forensic 16x16 grid
    const sx = width / 256;
    const sy = height / 192;
    const patchW = Math.round(32 * sx);
    const patchH = Math.round(32 * sy);
    const cellW = Math.max(4, Math.round(4 * sx));
    const cellH = Math.max(4, Math.round(4 * sy));
    for (let py = 0; py < patchH; py++) {
      for (let px = 0; px < patchW; px++) {
        const checker = ((Math.floor(px / cellW) + Math.floor(py / cellH)) % 2 === 0 ? 235 : 25);
        const r = Math.min(255, Math.max(0, checker));
        const g = Math.min(255, Math.max(0, 255 - checker));
        const b = Math.min(255, Math.max(0, 140));
        for (const [bx, by] of [
          [16, 16],
          [112, 96],
          [192, 32],
        ]) {
          const ox = Math.round(bx * sx);
          const oy = Math.round(by * sy);
          if (ox + px < width && oy + py < height) {
            const idx = ((oy + py) * width + (ox + px)) * 4;
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
            data[idx + 3] = 255;
          }
        }
      }
    }
  }

  return Buffer.from(jpeg.encode({ data, width, height }, 90).data);
}

describe('ProofSnap 2.0 — Trust Layer & Demo Data (12 Acceptance Tests)', () => {
  let server: http.Server;
  let baseUrl = '';
  let arjunToken = '';
  let ananyaToken = '';
  let rahulToken = '';

  beforeAll(async () => {
    await seedCompleteDemoDataset();
    const app = express();
    app.use(express.json({ limit: '10mb' }));
    app.use('/api', createApiRouter());

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    arjunToken = issueDemoSessionToken('demo_tnt_arjun').token;
    ananyaToken = issueDemoSessionToken('demo_lld_ananya').token;
    rahulToken = issueDemoSessionToken('demo_mgr_rahul').token;
  }, 30000);

  afterAll(async () => {
    await resetDemoDataset();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 30000);

  // TEST 1: Normal Smartphone Photo
  it('TEST 1: Normal smartphone photo with camera EXIF returns NO_KNOWN_INDICATORS and separates server upload vs unverified EXIF time', () => {
    const raw = makeNaturalJpeg(320, 240, false);
    const smartphoneJpeg = injectJpegMetadataSegments(raw, {
      make: 'Apple',
      model: 'iPhone 15 Pro',
      dateTimeOriginal: '2026:10:01 10:28:12',
    });

    const assessment = analyzeImageTrust({
      buffer: smartphoneJpeg,
      mimeType: 'image/jpeg',
      originalFilename: 'IMG_20261001_102812.jpg',
      storageObjectId: 'test_smartphone_001',
      serverUploadedAt: '2026-10-01T05:00:00.000Z',
      captureMethod: 'in_app_camera',
      deviceProvidedTime: '2026-10-01T04:58:12.000Z',
      includeGpsConsent: false,
    });

    expect(assessment.category).toBe('NO_KNOWN_INDICATORS');
    expect(assessment.metadata.cameraMake).toBe('Apple');
    expect(assessment.metadata.cameraModel).toBe('iPhone 15 Pro');
    expect(assessment.timestamps.claimedCaptureTime).toBe('2026-10-01T10:28:12');
    expect(assessment.timestamps.serverUploadTime).toBe('2026-10-01T05:00:00.000Z');
    expect(assessment.timestamps.verifiedProvenanceTime).toBeUndefined();
    expect(assessment.summary).not.toMatch(/\d+%\s*(authentic|real|genuine)/i);
    expect(assessment.limitations.length).toBeGreaterThanOrEqual(2);
  });

  // TEST 2: AI-Generated Image (Generator Metadata / C2PA)
  it('TEST 2: Image with AI generator metadata signatures is categorized INDICATORS_DETECTED with explicit signature disclosure', () => {
    const raw = makeNaturalJpeg(320, 240, false);
    const aiJpeg = injectJpegMetadataSegments(raw, {
      software: 'Midjourney v6.1 / trainedAlgorithmicMedia',
      c2paPayload: 'jumb c2pa claim_generator=Midjourney-v6 trainedAlgorithmicMedia',
    });

    const assessment = analyzeImageTrust({
      buffer: aiJpeg,
      mimeType: 'image/jpeg',
      originalFilename: 'ai_render.jpg',
      storageObjectId: 'test_ai_002',
      serverUploadedAt: '2026-11-10T10:00:00.000Z',
      captureMethod: 'imported_photo',
    });

    expect(['INDICATORS_DETECTED', 'MANUAL_REVIEW_REQUIRED']).toContain(assessment.category);
    expect(assessment.aiGenerationIndicators.generatorMetadataSignatures.length).toBeGreaterThan(0);
    expect(assessment.aiGenerationIndicators.c2paPresent).toBe(true);
  });

  // TEST 3: Edited Image (Photoshop Software Tag + Copy-Move Cloned Regions)
  it('TEST 3: Edited image with Adobe Photoshop tag and cloned patches triggers MANUAL_REVIEW_REQUIRED or INDICATORS_DETECTED', () => {
    const rawCloned = makeNaturalJpeg(512, 384, true);
    const editedJpeg = injectJpegMetadataSegments(rawCloned, {
      make: 'Canon',
      model: 'EOS R6',
      software: 'Adobe Photoshop 2026 (Windows)',
      dateTimeOriginal: '2026:11:01 12:00:00',
    });

    const assessment = analyzeImageTrust({
      buffer: editedJpeg,
      mimeType: 'image/jpeg',
      originalFilename: 'edited_wall.jpg',
      storageObjectId: 'test_edited_003',
      serverUploadedAt: '2026-11-05T12:00:00.000Z',
      captureMethod: 'imported_photo',
    });

    expect(['MANUAL_REVIEW_REQUIRED', 'INDICATORS_DETECTED']).toContain(assessment.category);
    expect(assessment.manipulationIndicators.editingSoftwareDetected).toContain('Adobe Photoshop');
    expect(assessment.manipulationIndicators.copyMoveBlocksDetected).toBeGreaterThanOrEqual(2);
  });

  // TEST 4: Stripped-EXIF Photo (WhatsApp/SMS Re-Compressed)
  it('TEST 4: Stripped-EXIF photo returns INSUFFICIENT_INFORMATION and explicitly does NOT accuse user of fraud', () => {
    const strippedJpeg = makeNaturalJpeg(320, 240, false);

    const assessment = analyzeImageTrust({
      buffer: strippedJpeg,
      mimeType: 'image/jpeg',
      originalFilename: 'WhatsApp_Image_2026.jpg',
      storageObjectId: 'test_stripped_004',
      serverUploadedAt: '2026-11-12T08:30:00.000Z',
      captureMethod: 'imported_photo',
    });

    expect(assessment.category).toBe('INSUFFICIENT_INFORMATION');
    expect(assessment.metadata.exifPresent).toBe(false);
    expect(assessment.summary.toLowerCase()).not.toContain('fraud');
    expect(assessment.limitations.some((l) => /whatsapp|messaging|strip/i.test(l))).toBe(true);
  });

  // TEST 5: Modified Future EXIF Timestamp
  it('TEST 5: Modified future EXIF capture date raises timestamp conflict warning while preserving authoritative server upload time', () => {
    const raw = makeNaturalJpeg(320, 240, false);
    const futureExifJpeg = injectJpegMetadataSegments(raw, {
      make: 'Samsung',
      model: 'Galaxy S25',
      dateTimeOriginal: '2029:06:15 14:30:00',
    });

    const assessment = analyzeImageTrust({
      buffer: futureExifJpeg,
      mimeType: 'image/jpeg',
      originalFilename: 'backdated.jpg',
      storageObjectId: 'test_future_exif_005',
      serverUploadedAt: '2026-11-12T08:30:00.000Z',
      captureMethod: 'imported_photo',
    });

    expect(assessment.manipulationIndicators.metadataConflictDetected).toBe(true);
    expect(assessment.timestamps.conflictWarning).toBeTruthy();
    expect(assessment.timestamps.serverUploadTime).toBe('2026-11-12T08:30:00.000Z');
    expect(['INDICATORS_DETECTED', 'MANUAL_REVIEW_REQUIRED']).toContain(assessment.category);
  });

  // TEST 6: Tenant Attempts to Delete Uploaded Evidence
  it('TEST 6: Tenant attempting DELETE /api/evidence/IMG-001 receives 403, image remains preserved, and IMAGE_DELETE_REJECTED is audit-logged', async () => {
    const res = await fetch(
      `${baseUrl}/api/evidence/IMG-001?propertyId=PROP-001&inspectionId=INSP-001`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${arjunToken}` },
      },
    );
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.auditEvent?.action).toBe('IMAGE_DELETE_REJECTED');

    const store = await ensureDemoDatasetLoaded();
    expect(store.images.some((im) => im.id === 'IMG-001')).toBe(true);
    expect(verifyAuditChain(store.auditLogs).valid).toBe(true);
  });

  // TEST 7: Landlord Replaces Photo (Non-Destructive Versioned Replacement)
  it('TEST 7: Landlord replacing IMG-001 appends v2 with parentImageId while preserving original IMG-001 and audit hash chain', async () => {
    const replacementBuf = injectJpegMetadataSegments(makeNaturalJpeg(320, 240, false), {
      make: 'Apple',
      model: 'iPhone 15 Pro',
      dateTimeOriginal: '2026:12:02 09:45:00',
    });
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(replacementBuf)], { type: 'image/jpeg' }), 'retake_v2.jpg');
    form.append('reason', 'Higher clarity daylight photograph of window corner');
    form.append('propertyId', 'PROP-001');
    form.append('inspectionId', 'INSP-001');
    form.append('previousVersion', '1');
    form.append('captureMethod', 'in_app_camera');

    const res = await fetch(`${baseUrl}/api/evidence/IMG-001/replace`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ananyaToken}` },
      body: form,
    });
    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.originalPreserved).toBe(true);
    expect(body.replacement.version).toBe(2);
    expect(body.replacement.parentImageId).toBe('IMG-001');
    expect(body.auditEvent.action).toBe('IMAGE_REPLACEMENT_VERSIONED');

    const store = await ensureDemoDatasetLoaded();
    const original = store.images.find((im) => im.id === 'IMG-001');
    const v2 = store.images.find((im) => im.id === body.replacement.id);
    expect(original).toBeTruthy();
    expect(original?.supersededByImageId).toBe(body.replacement.id);
    expect(v2?.parentImageId).toBe('IMG-001');
    expect(verifyAuditChain(store.auditLogs).valid).toBe(true);
  });

  // TEST 8: Tenant Views Historical Move-In, Periodic, and Move-Out Inspections
  it('TEST 8: Tenant Arjun Verma accesses chronological Move-In (INSP-001), Periodic (INSP-002), and Move-Out (INSP-003) records for PROP-001', async () => {
    const res = await fetch(`${baseUrl}/api/demo/workspace`, {
      headers: { Authorization: `Bearer ${arjunToken}` },
    });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.properties.map((p: { id: string }) => p.id)).toEqual(['PROP-001']);
    const inspIds = data.inspections.map((i: { id: string }) => i.id);
    expect(inspIds).toEqual(expect.arrayContaining(['INSP-001', 'INSP-002', 'INSP-003']));
    expect(data.auditVerification.valid).toBe(true);
  });

  // TEST 9: Tenant and Landlord See Identical Underlying Finalized Evidence
  it('TEST 9: Tenant Arjun Verma and Landlord Ananya Mehta receive identical finalized evidence hashes and findings for INSP-001', async () => {
    const [tenantRes, landlordRes] = await Promise.all([
      fetch(`${baseUrl}/api/demo/workspace`, {
        headers: { Authorization: `Bearer ${arjunToken}` },
      }).then((r) => r.json()),
      fetch(`${baseUrl}/api/demo/workspace`, {
        headers: { Authorization: `Bearer ${ananyaToken}` },
      }).then((r) => r.json()),
    ]);

    const tImg = tenantRes.images.find((i: { id: string }) => i.id === 'IMG-001');
    const lImg = landlordRes.images.find((i: { id: string }) => i.id === 'IMG-001');
    expect(tImg.sha256).toBe(lImg.sha256);
    expect(tImg.serverUploadedAt).toBe(lImg.serverUploadedAt);

    const tFinding = tenantRes.findings.find((f: { inspectionId: string }) => f.inspectionId === 'INSP-003');
    const lFinding = landlordRes.findings.find((f: { inspectionId: string }) => f.inspectionId === 'INSP-003');
    expect(tFinding.id).toBe(lFinding.id);
    expect(tFinding.observation).toBe(lFinding.observation);
    expect(tFinding.classification).toBe(lFinding.classification);
  });

  // TEST 10: Unauthorized Tenant Access Rejected & Audit Logged
  it('TEST 10: Tenant Arjun Verma requesting unauthorized PROP-002 (Skyline Heights) receives 403 and logs UNAUTHORIZED_ACCESS_DENIED', async () => {
    const res = await fetch(`${baseUrl}/api/demo/properties/PROP-002`, {
      headers: { Authorization: `Bearer ${arjunToken}` },
    });
    const body = await res.json();

    expect(res.status).toBe(403);
    expect(body.error).toMatch(/access denied|authorized/i);

    const store = await ensureDemoDatasetLoaded();
    const deniedEvent = store.auditLogs.find(
      (ev) => ev.action === 'UNAUTHORIZED_ACCESS_DENIED' && ev.propertyId === 'PROP-002',
    );
    expect(deniedEvent).toBeTruthy();
    expect(verifyAuditChain(store.auditLogs).valid).toBe(true);
  });

  // TEST 11: Neutral Dispute Report Generation (Green Residency Wall Crack)
  it('TEST 11: Neutral Dispute PDF for Green Residency Wall Crack (DISP-001) compiles successfully with DEMO DATA stamp and valid download', async () => {
    const res = await fetch(`${baseUrl}/api/demo/disputes/DISP-001/report`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${arjunToken}` },
    });
    const report = await res.json();

    expect(res.status).toBe(201);
    expect(report.reportType).toBe('dispute_report');
    expect(report.pdfSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(report.isDemo).toBe(true);

    // Confirm signed PDF download URL serves real PDF bytes
    const pdfRes = await fetch(`${baseUrl}${report.downloadUrl}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toContain('application/pdf');
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  // TEST 12: Synthetic Demo Dataset Transparency + 10 Sample PDFs + Audit Tamper Detection
  it('TEST 12: All demo artifacts carry explicit DEMO labels, 10 sample PDFs exist on disk, and hash-chain tamper detection catches mutations', async () => {
    const res = await fetch(`${baseUrl}/api/demo/workspace`, {
      headers: { Authorization: `Bearer ${rahulToken}` },
    });
    const workspace = await res.json();

    expect(workspace.properties.length).toBeGreaterThanOrEqual(5);
    expect(workspace.inspections.length).toBeGreaterThanOrEqual(10);
    expect(workspace.reports.length).toBeGreaterThanOrEqual(10);
    expect(workspace.images.every((im: { isDemo?: boolean; demoLabel?: string }) => im.isDemo && im.demoLabel?.includes('DEMO'))).toBe(true);
    expect(workspace.inspections.every((ins: { isDemo?: boolean }) => ins.isDemo)).toBe(true);

    // Verify manifest directory and 10 sample PDFs on disk
    const demoDir = path.resolve(process.cwd(), 'demo_data');
    for (const file of [
      'users.json',
      'properties.json',
      'rooms.json',
      'inspections.json',
      'findings.json',
      'evidence.json',
      'comments.json',
      'expected_results.json',
    ]) {
      expect(fs.existsSync(path.join(demoDir, file))).toBe(true);
    }

    const pdfFiles = fs
      .readdirSync(path.join(demoDir, 'reports'))
      .filter((f) => f.endsWith('.pdf'));
    expect(pdfFiles.length).toBeGreaterThanOrEqual(10);

    // Verify hash-chain tamper detection immediately catches a modified audit event
    const store = await ensureDemoDatasetLoaded();
    expect(verifyAuditChain(store.auditLogs).valid).toBe(true);

    const tampered = store.auditLogs.map((ev, idx) =>
      idx === 1 ? { ...ev, summary: 'TAMPERED SUMMARY BY MALICIOUS ACTOR' } : ev,
    );
    const check = verifyAuditChain(tampered);
    expect(check.valid).toBe(false);
    expect(check.brokenAtEventId).toBe(store.auditLogs[1].id);
  });
});
