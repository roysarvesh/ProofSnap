import PDFDocument from 'pdfkit';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AgentRun,
  AuditChainVerification,
  AuditLog,
  Comment,
  Dispute,
  Inspection,
  InspectionImage,
  InspectionReport,
  Property,
  Room,
  VisualFinding,
} from '../../src/types/domain';
import { TRUST_CATEGORY_META } from '../../src/types/domain';
import { computeSha256, createSignedFileUrl, resolveConfinedPath } from '../security/evidenceStore';

const NAVY = '#0F1E36';
const SLATE = '#42526E';
const MUTED = '#6B778C';
const EMERALD = '#157F56';
const CRIMSON = '#991B1B';
const BORDER = '#E2DED6';
const WARM = '#F8F7F4';

export const DEMO_REPORT_BANNER = 'DEMONSTRATION DATA - NOT A REAL INSPECTION';

function renderPdfToBuffer(build: (doc: PDFKit.PDFDocument) => void, title: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margin: 46,
      info: {
        Title: title,
        Author: 'ProofSnap 2.0 Trust Layer',
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    build(doc);
    doc.end();
  });
}

function drawHeader(
  doc: PDFKit.PDFDocument,
  title: string,
  subtitle: string,
  isDemo: boolean,
) {
  doc.rect(0, 0, doc.page.width, isDemo ? 98 : 80).fill(NAVY);
  if (isDemo) {
    doc.rect(0, 0, doc.page.width, 20).fill('#92400E');
    doc
      .fillColor('#FEF3C7')
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(DEMO_REPORT_BANNER, 46, 6, { width: doc.page.width - 92, align: 'center' });
  }
  const topY = isDemo ? 30 : 20;
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15).text(title, 46, topY, {
    width: doc.page.width - 92,
  });
  doc.fillColor('#C5D0E0').font('Helvetica').fontSize(8.8).text(subtitle, 46, topY + 24, {
    width: doc.page.width - 92,
  });
  doc.y = (isDemo ? 98 : 80) + 18;
}

function embedDemoImage(
  doc: PDFKit.PDFDocument,
  demoImagesDir: string,
  filename: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  caption: string,
) {
  doc.save();
  doc.rect(x, y, w, h).fillAndStroke('#F3F1EC', BORDER);
  if (filename) {
    try {
      const fullPath = resolveConfinedPath(demoImagesDir, filename);
      if (fs.existsSync(fullPath)) {
        doc.image(fullPath, x + 2, y + 2, { fit: [w - 4, h - 4], align: 'center', valign: 'center' });
      }
    } catch {
      doc.fillColor(MUTED).fontSize(7.5).text('Image unavailable', x + 6, y + h / 2 - 4, { width: w - 12, align: 'center' });
    }
  } else {
    doc.fillColor(MUTED).fontSize(7.5).text('No image paired', x + 6, y + h / 2 - 4, { width: w - 12, align: 'center' });
  }
  doc.fillColor(SLATE).font('Helvetica').fontSize(7).text(caption, x, y + h + 4, { width: w, align: 'center' });
  doc.restore();
}

export interface DemoDatasetForReports {
  properties: Property[];
  rooms: Room[];
  inspections: Inspection[];
  images: InspectionImage[];
  findings: VisualFinding[];
  comments: Comment[];
  disputes: Dispute[];
  agentRuns: AgentRun[];
  auditLogs: AuditLog[];
  auditVerification: AuditChainVerification;
  demoImagesDir: string;
  demoReportsDir: string;
}

export async function generateAllTenSampleReports(
  data: DemoDatasetForReports,
): Promise<InspectionReport[]> {
  fs.mkdirSync(data.demoReportsDir, { recursive: true });
  const green = data.properties.find((p) => p.id === 'PROP-001')!;
  const moveIn = data.inspections.find((i) => i.id === 'INSP-001')!;
  const moveOut = data.inspections.find((i) => i.id === 'INSP-003')!;
  const imgById = new Map(data.images.map((im) => [im.id, im]));
  const roomById = new Map(data.rooms.map((r) => [r.id, r]));

  const writeSample = async (spec: {
    id: string;
    filename: string;
    title: string;
    reportType: string;
    property: Property;
    inspectionId: string;
    verificationStatus: 'verified' | 'flagged';
    unresolvedCount: number;
    build: (doc: PDFKit.PDFDocument) => void;
  }): Promise<InspectionReport> => {
    const buf = await renderPdfToBuffer(spec.build, spec.title);
    const outPath = resolveConfinedPath(data.demoReportsDir, spec.filename);
    fs.writeFileSync(outPath, buf);
    const pdfSha256 = computeSha256(buf);
    const signed = createSignedFileUrl('demo_report', spec.filename, 3600 * 24 * 30);
    return {
      id: spec.id,
      propertyId: spec.property.id,
      inspectionId: spec.inspectionId,
      ownerId: spec.property.ownerId,
      generatedBy: 'demo_mgr_rahul',
      participantIds: spec.property.participantIds,
      title: spec.title,
      reportType: spec.reportType,
      verificationStatus: spec.verificationStatus,
      pdfSha256,
      downloadUrl: signed.url,
      shareExpiresAt: signed.expiresAt,
      unresolvedCount: spec.unresolvedCount,
      isDemo: true,
      demoLabel: DEMO_REPORT_BANNER,
      createdAt: '2026-12-02T10:00:00+05:30',
    };
  };

  const reports: InspectionReport[] = [];

  // 1. Sample Move-In Inspection PDF
  reports.push(
    await writeSample({
      id: 'RPT-DEMO-01',
      filename: '01_move_in_inspection_green_residency.pdf',
      title: '01. Move-In Inspection Report — Green Residency (PROP-001)',
      reportType: 'move_in_inspection',
      property: green,
      inspectionId: moveIn.id,
      verificationStatus: 'verified',
      unresolvedCount: 0,
      build: (doc) => {
        drawHeader(doc, 'Move-In Baseline Inspection Report', `${green.name} · ${green.address} · Inspection ${moveIn.id}`, true);
        const w = doc.page.width - 92;
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(10).text('Inspection Overview');
        doc.moveDown(0.25);
        doc.fillColor(SLATE).font('Helvetica').fontSize(8.8).text(
          `Landlord: Ananya Mehta | Tenant: Arjun Verma | Date: 01 October 2026, 10:30 AM IST (DEMO DATA) | Status: FINALIZED\nSummary: ${moveIn.summary || ''}`,
          { width: w, lineGap: 2 },
        );
        doc.moveDown(0.6);
        const imgs = data.images.filter((im) => im.inspectionId === moveIn.id);
        let xOff = 46;
        const top = doc.y;
        for (const im of imgs.slice(0, 3)) {
          embedDemoImage(doc, data.demoImagesDir, im.storageKey, xOff, top, 165, 112, `${im.id} · ${roomById.get(im.roomId)?.name || ''} (${im.surfaceTag})`);
          xOff += 176;
        }
        doc.y = top + 138;
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text('Evidence Hash Manifest (SHA-256)');
        doc.moveDown(0.2);
        for (const im of imgs) {
          doc.fillColor(SLATE).font('Courier').fontSize(7.5).text(
            `${im.id} | ${im.captureMethod} | Upload: ${im.serverUploadedAt} | SHA-256: ${im.sha256}`,
            { width: w },
          );
        }
      },
    }),
  );

  // 2. Sample Move-Out Inspection PDF
  reports.push(
    await writeSample({
      id: 'RPT-DEMO-02',
      filename: '02_move_out_inspection_green_residency.pdf',
      title: '02. Move-Out Inspection Report — Green Residency (PROP-001)',
      reportType: 'move_out_inspection',
      property: green,
      inspectionId: moveOut.id,
      verificationStatus: 'flagged',
      unresolvedCount: 1,
      build: (doc) => {
        drawHeader(doc, 'Move-Out Inspection Report', `${green.name} · ${green.address} · Inspection ${moveOut.id}`, true);
        const w = doc.page.width - 92;
        doc.fillColor(SLATE).font('Helvetica').fontSize(8.8).text(
          `Baseline Reference: ${moveIn.id} (01 Oct 2026) | Move-Out Recorded: 01 Dec 2026, 03:20 PM IST (DEMO DATA)\nNeutrality Notice: Findings document observable visual changes only and never determine legal fault.`,
          { width: w, lineGap: 2 },
        );
        doc.moveDown(0.6);
        const moveOutFindings = data.findings.filter((f) => f.inspectionId === moveOut.id);
        for (const f of moveOutFindings) {
          if (doc.y > 560) doc.addPage();
          doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text(`${roomById.get(f.roomId)?.name || ''} — ${f.surface} (${f.classification})`);
          doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(f.observation, { width: w });
          const base = f.baselineImageId ? imgById.get(f.baselineImageId) : undefined;
          const curr = imgById.get(f.currentImageId);
          const top = doc.y + 8;
          embedDemoImage(doc, data.demoImagesDir, base?.storageKey, 46, top, 165, 108, `Baseline ${base?.id || 'N/A'}`);
          embedDemoImage(doc, data.demoImagesDir, curr?.storageKey, 222, top, 165, 108, `Move-Out ${curr?.id || ''}`);
          const heatKey = f.heatmapUrl ? new URL(f.heatmapUrl, 'http://localhost').searchParams.get('key') || undefined : undefined;
          embedDemoImage(doc, data.demoImagesDir, heatKey, 398, top, 165, 108, `SSIM ${f.ssimScore.toFixed(3)} Heatmap`);
          doc.y = top + 132;
        }
      },
    }),
  );

  // 3. Sample Before-and-After Comparison PDF
  reports.push(
    await writeSample({
      id: 'RPT-DEMO-03',
      filename: '03_before_after_comparison_green_residency.pdf',
      title: '03. Before-and-After Visual Comparison Report — Living Room & Kitchen',
      reportType: 'before_after_comparison',
      property: green,
      inspectionId: moveOut.id,
      verificationStatus: 'flagged',
      unresolvedCount: 1,
      build: (doc) => {
        drawHeader(doc, 'Before-and-After Computer Vision Comparison', 'Luminance-Normalized SSIM, Alignment & Localized Diff Regions', true);
        const w = doc.page.width - 92;
        const pairedFindings = data.findings.filter((f) => f.baselineImageId).slice(0, 4);
        for (const f of pairedFindings) {
          if (doc.y > 540) doc.addPage();
          const base = imgById.get(f.baselineImageId!);
          const curr = imgById.get(f.currentImageId);
          doc.fillColor(EMERALD).font('Helvetica-Bold').fontSize(10).text(`${roomById.get(f.roomId)?.name || f.roomId} · ${f.surface}`);
          doc.fillColor(MUTED).font('Courier').fontSize(7.8).text(
            `Classification: ${f.classification} | SSIM: ${f.ssimScore.toFixed(3)} | Alignment: ${f.alignmentStatus} | Regions: ${f.regions?.length ?? 0}`,
          );
          doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(f.observation, { width: w });
          const top = doc.y + 6;
          embedDemoImage(doc, data.demoImagesDir, base?.storageKey, 46, top, 165, 104, `Before (${base?.id})`);
          embedDemoImage(doc, data.demoImagesDir, curr?.storageKey, 222, top, 165, 104, `After (${curr?.id})`);
          const heatKey = f.heatmapUrl ? new URL(f.heatmapUrl, 'http://localhost').searchParams.get('key') || undefined : undefined;
          embedDemoImage(doc, data.demoImagesDir, heatKey, 398, top, 165, 104, 'Difference Heatmap');
          doc.y = top + 128;
        }
      },
    }),
  );

  // 4. Sample Image Authenticity Assessment PDF
  reports.push(
    await writeSample({
      id: 'RPT-DEMO-04',
      filename: '04_image_authenticity_assessment.pdf',
      title: '04. ProofSnap Image Trust Analyzer — Provenance & Forensics Report',
      reportType: 'image_authenticity_assessment',
      property: green,
      inspectionId: 'INSP-010',
      verificationStatus: 'flagged',
      unresolvedCount: 2,
      build: (doc) => {
        drawHeader(doc, 'ProofSnap Image Trust Analyzer Report', 'Probabilistic Provenance, Metadata, EXIF & Manipulation Assessment', true);
        const w = doc.page.width - 92;
        doc.fillColor(CRIMSON).font('Helvetica-Bold').fontSize(8.5).text(
          'Methodological Boundary: Detection is probabilistic. ProofSnap never assigns fabricated authenticity percentages, never claims an image is authentic solely due to absent indicators, and never treats missing EXIF metadata as proof of fraud.',
          { width: w, lineGap: 2 },
        );
        doc.moveDown(0.5);
        for (const im of data.images.slice(0, 8)) {
          if (doc.y > 620) doc.addPage();
          const t = im.trustAssessment;
          if (!t) continue;
          doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text(`${im.id} (${im.surfaceTag}) — ${TRUST_CATEGORY_META[t.category].label}`);
          doc.fillColor(SLATE).font('Helvetica').fontSize(8.2).text(t.summary, { width: w });
          doc.fillColor(MUTED).font('Courier').fontSize(7.5).text(
            `Capture: ${im.captureMethod} | Claimed EXIF: ${t.timestamps.claimedCaptureTime || 'None'} | Server Upload: ${t.timestamps.serverUploadTime} | C2PA: ${t.aiGenerationIndicators.c2paPresent ? 'Present' : 'Absent'} | Copy-Move Blocks: ${t.manipulationIndicators.copyMoveBlocksDetected} | SHA-256: ${im.sha256.slice(0, 24)}...`,
            { width: w },
          );
          doc.moveDown(0.45);
        }
      },
    }),
  );

  // 5. Sample Evidence Timeline Report PDF
  reports.push(
    await writeSample({
      id: 'RPT-DEMO-05',
      filename: '05_evidence_timeline_green_residency.pdf',
      title: '05. Property Evidence Timeline — Green Residency Living Room',
      reportType: 'evidence_timeline',
      property: green,
      inspectionId: moveOut.id,
      verificationStatus: 'verified',
      unresolvedCount: 0,
      build: (doc) => {
        drawHeader(doc, 'Property Evidence Timeline', 'Green Residency (PROP-001) · Living Room · Oct 2026 – Dec 2026 (IST)', true);
        const w = doc.page.width - 92;
        const timelineImgs = ['IMG-001', 'IMG-002', 'IMG-003']
          .map((id) => imgById.get(id))
          .filter((x): x is InspectionImage => Boolean(x));
        for (const im of timelineImgs) {
          if (doc.y > 540) doc.addPage();
          doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(10).text(`${im.id} · ${im.viewpointLabel}`);
          doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(
            `Server Upload (IST): ${im.serverUploadedAt} | Uploaded By: ${im.uploadedByName || im.uploadedBy} (${im.uploadedByRole || ''}) | Method: ${im.captureMethod}\nTrust Status: ${im.trustAssessment ? TRUST_CATEGORY_META[im.trustAssessment.category].label : 'N/A'} | SHA-256: ${im.sha256}`,
            { width: w },
          );
          const top = doc.y + 6;
          embedDemoImage(doc, data.demoImagesDir, im.storageKey, 46, top, 240, 145, `${im.id} — Original Upload Preserved`);
          doc.y = top + 168;
        }
      },
    }),
  );

  // 6. Sample Dispute Report PDF
  reports.push(
    await writeSample({
      id: 'RPT-DEMO-06',
      filename: '06_dispute_evidence_report_wall_crack.pdf',
      title: '06. Neutral Dispute Evidence Report — Green Residency Living Room Wall Crack',
      reportType: 'dispute_report',
      property: green,
      inspectionId: moveOut.id,
      verificationStatus: 'flagged',
      unresolvedCount: 1,
      build: (doc) => {
        drawHeader(doc, 'Neutral Dispute Evidence Report', 'Living Room Wall Crack Near Window · Non-Attributional Compilation', true);
        const w = doc.page.width - 92;
        const dispute = data.disputes[0];
        const finding = data.findings.find((f) => f.id === dispute?.findingId);
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(10).text('Dispute Statement & Neutrality Policy');
        doc.fillColor(SLATE).font('Helvetica').fontSize(8.8).text(
          'ProofSnap does not adjudicate responsibility or liability. This report compiles the original move-in photograph, subsequent move-out photograph, computer vision difference map, timestamps, provenance status, and all comments from both parties.',
          { width: w, lineGap: 2 },
        );
        doc.moveDown(0.5);
        if (finding) {
          const base = finding.baselineImageId ? imgById.get(finding.baselineImageId) : undefined;
          const curr = imgById.get(finding.currentImageId);
          const top = doc.y;
          embedDemoImage(doc, data.demoImagesDir, base?.storageKey, 46, top, 165, 110, `Move-In ${base?.id} (01 Oct 2026)`);
          embedDemoImage(doc, data.demoImagesDir, curr?.storageKey, 222, top, 165, 110, `Move-Out ${curr?.id} (01 Dec 2026)`);
          const heatKey = finding.heatmapUrl ? new URL(finding.heatmapUrl, 'http://localhost').searchParams.get('key') || undefined : undefined;
          embedDemoImage(doc, data.demoImagesDir, heatKey, 398, top, 165, 110, `Diff Heatmap (SSIM ${finding.ssimScore.toFixed(3)})`);
          doc.y = top + 134;
          doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text('AI Visual Observation');
          doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(finding.observation, { width: w });
        }
        doc.moveDown(0.5);
        doc.fillColor(CRIMSON).font('Helvetica-Bold').fontSize(9.5).text('Recorded Dispute & Party Comments');
        if (dispute) {
          doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(
            `Dispute ${dispute.id} [${dispute.status.toUpperCase()}] — Raised by ${dispute.raisedByName || dispute.raisedBy} (${dispute.raisedByRole}): "${dispute.reason}"`,
            { width: w },
          );
        }
        doc.moveDown(0.3);
        const relComments = data.comments.filter((c) => c.inspectionId === moveOut.id);
        for (const c of relComments) {
          doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(
            `• ${c.authorName} (${c.authorRole}) [${c.createdAt}]: ${c.body}`,
            { width: w },
          );
        }
      },
    }),
  );

  // 7. Sample Tenant Inspection Summary PDF
  reports.push(
    await writeSample({
      id: 'RPT-DEMO-07',
      filename: '07_tenant_inspection_summary_arjun_verma.pdf',
      title: '07. Tenant Inspection Summary — Arjun Verma (Green Residency)',
      reportType: 'tenant_summary',
      property: green,
      inspectionId: moveOut.id,
      verificationStatus: 'flagged',
      unresolvedCount: 1,
      build: (doc) => {
        drawHeader(doc, 'Tenant Transparency Summary', 'Prepared for Arjun Verma (Tenant) · Green Residency, Sector 45, Gurugram', true);
        const w = doc.page.width - 92;
        const propInsps = data.inspections.filter((i) => i.propertyId === green.id);
        doc.fillColor(SLATE).font('Helvetica').fontSize(8.8).text(
          'This summary mirrors the exact finalized evidence records visible to the landlord and property manager. Original move-in photographs remain preserved and immutable.',
          { width: w },
        );
        doc.moveDown(0.6);
        for (const ins of propInsps) {
          const imgs = data.images.filter((im) => im.inspectionId === ins.id);
          const finds = data.findings.filter((f) => f.inspectionId === ins.id);
          doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text(`${ins.id} · ${ins.title} (${ins.status.toUpperCase()})`);
          doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(
            `Timestamp (IST): ${ins.verifiedEventAt || ins.createdAt} | Photos: ${imgs.length} | Findings: ${finds.length}\n${ins.summary || ''}`,
            { width: w },
          );
          doc.moveDown(0.4);
        }
      },
    }),
  );

  // 8. Sample Landlord Property Summary PDF
  reports.push(
    await writeSample({
      id: 'RPT-DEMO-08',
      filename: '08_landlord_property_summary_ananya_mehta.pdf',
      title: '08. Landlord Portfolio Summary — Ananya Mehta (5 Properties)',
      reportType: 'landlord_summary',
      property: green,
      inspectionId: moveOut.id,
      verificationStatus: 'verified',
      unresolvedCount: data.disputes.filter((d) => d.status !== 'resolved').length,
      build: (doc) => {
        drawHeader(doc, 'Landlord Property Portfolio Summary', 'Ananya Mehta · Portfolio Evidence, Occupancy & Risk Register', true);
        const w = doc.page.width - 92;
        for (const prop of data.properties) {
          const insps = data.inspections.filter((i) => i.propertyId === prop.id);
          const finds = data.findings.filter((f) => f.propertyId === prop.id);
          const newDmg = finds.filter((f) => f.classification === 'NEW_DAMAGE').length;
          doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text(`${prop.id} · ${prop.name} — ${prop.bhkLabel || prop.propertyType}`);
          doc.fillColor(SLATE).font('Helvetica').fontSize(8.4).text(
            `Location: ${prop.address} | Status: ${prop.occupancyStatus || 'Active'} | Tenant: ${prop.tenantName || 'Vacant'} | Inspections: ${insps.length} | New Damage Observations: ${newDmg}`,
            { width: w },
          );
          doc.moveDown(0.35);
        }
      },
    }),
  );

  // 9. Sample Agent Execution Report PDF
  reports.push(
    await writeSample({
      id: 'RPT-DEMO-09',
      filename: '09_six_seat_agent_execution_report.pdf',
      title: '09. Six-Seat Agent Orchestration Execution Report',
      reportType: 'agent_execution_report',
      property: green,
      inspectionId: moveOut.id,
      verificationStatus: 'verified',
      unresolvedCount: 0,
      build: (doc) => {
        drawHeader(doc, 'Six-Seat Agent Orchestration Report', 'Deterministic-First Execution, Handoffs, Retries & Verification Gates', true);
        const w = doc.page.width - 92;
        for (const run of data.agentRuns) {
          doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text(`Run ${run.id} · Inspection ${run.inspectionId} · Board: ${run.boardStatus}`);
          doc.fillColor(MUTED).font('Courier').fontSize(7.8).text(
            `Model: ${run.modelUsed} | Duration: ${run.totalDurationMs}ms | Gemini Calls: ${run.geminiCallsCount} | Retries: ${run.retryCount}`,
          );
          doc.fillColor(SLATE).font('Helvetica').fontSize(8.4).text(run.summary || '', { width: w });
          if (run.seatStatuses) {
            for (const [seat, snap] of Object.entries(run.seatStatuses)) {
              doc.fillColor(SLATE).font('Courier').fontSize(7.5).text(
                `  - ${seat}: [${snap.status}] (${snap.durationMs}ms, retries=${snap.retries}) ${snap.summary}`,
                { width: w },
              );
            }
          }
          doc.moveDown(0.5);
        }
      },
    }),
  );

  // 10. Sample Evidence Audit Report PDF
  reports.push(
    await writeSample({
      id: 'RPT-DEMO-10',
      filename: '10_evidence_audit_chain_report.pdf',
      title: '10. Append-Only Evidence Audit & Hash-Chain Verification Report',
      reportType: 'evidence_audit_report',
      property: green,
      inspectionId: moveOut.id,
      verificationStatus: data.auditVerification.valid ? 'verified' : 'flagged',
      unresolvedCount: 0,
      build: (doc) => {
        drawHeader(doc, 'Evidence Audit & Hash-Chain Verification Report', 'Append-Only Event Ledger, Versioning & Tamper-Evidence Disclosure', true);
        const w = doc.page.width - 92;
        doc.fillColor(EMERALD).font('Helvetica-Bold').fontSize(9.5).text(
          `Chain Integrity Verification: ${data.auditVerification.valid ? 'VALID' : 'BROKEN'} (${data.auditVerification.totalEvents} linked events)`,
        );
        doc.fillColor(MUTED).font('Courier').fontSize(7.5).text(`Head Event Hash: ${data.auditVerification.headHash}`, { width: w });
        doc.moveDown(0.3);
        doc.fillColor(SLATE).font('Helvetica').fontSize(8.2).text(data.auditVerification.disclosure, { width: w, lineGap: 1.5 });
        doc.moveDown(0.5);
        for (const ev of data.auditLogs.slice(0, 22)) {
          if (doc.y > 685) doc.addPage();
          doc.fillColor(NAVY).font('Courier-Bold').fontSize(7.5).text(`${ev.id} | ${ev.action} | ${ev.createdAt}`);
          doc.fillColor(SLATE).font('Helvetica').fontSize(8).text(ev.summary, { width: w });
          doc.fillColor(MUTED).font('Courier').fontSize(6.8).text(
            `prev=${ev.previousEventHash?.slice(0, 18)}... -> hash=${ev.eventHash?.slice(0, 18)}...`,
          );
          doc.moveDown(0.25);
        }
      },
    }),
  );

  return reports;
}

/**
 * Generates a live neutral dispute PDF report for either real or demo disputes.
 */
export async function generateNeutralDisputePdf(params: {
  property: Property;
  inspection: Inspection;
  finding: VisualFinding;
  dispute: Dispute;
  baselineImage?: InspectionImage;
  currentImage?: InspectionImage;
  comments: Comment[];
  isDemo: boolean;
  demoImagesDir?: string;
}): Promise<{ reportId: string; pdfSha256: string; downloadUrl: string; shareExpiresAt: string }> {
  const reportId = `rpt_dispute_${Date.now().toString(36)}`;
  const filename = `${reportId}.pdf`;
  const buf = await renderPdfToBuffer((doc) => {
    drawHeader(
      doc,
      'Neutral Dispute Evidence Report',
      `${params.property.name} · Inspection ${params.inspection.id} · Dispute ${params.dispute.id}`,
      params.isDemo,
    );
    const w = doc.page.width - 92;
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(10).text('Neutral Evidence Notice');
    doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(
      'ProofSnap provides neutral visual documentation and never determines fault or legal liability. Both parties’ statements, timestamps, provenance assessments, and original hashes are preserved verbatim below.',
      { width: w, lineGap: 2 },
    );
    doc.moveDown(0.5);

    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(10).text(`Finding: ${params.finding.surface} (${params.finding.classification})`);
    doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(params.finding.observation, { width: w });
    doc.moveDown(0.4);

    if (params.isDemo && params.demoImagesDir) {
      const top = doc.y;
      embedDemoImage(doc, params.demoImagesDir, params.baselineImage?.storageKey, 46, top, 165, 110, `Baseline ${params.baselineImage?.id || 'N/A'}`);
      embedDemoImage(doc, params.demoImagesDir, params.currentImage?.storageKey, 222, top, 165, 110, `Subsequent ${params.currentImage?.id || 'N/A'}`);
      const heatKey = params.finding.heatmapUrl ? new URL(params.finding.heatmapUrl, 'http://localhost').searchParams.get('key') || undefined : undefined;
      embedDemoImage(doc, params.demoImagesDir, heatKey, 398, top, 165, 110, `Diff Heatmap (SSIM ${params.finding.ssimScore.toFixed(3)})`);
      doc.y = top + 134;
    }

    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text('Timestamps & Provenance');
    if (params.baselineImage) {
      doc.fillColor(SLATE).font('Courier').fontSize(7.5).text(
        `Baseline ${params.baselineImage.id} | Upload: ${params.baselineImage.serverUploadedAt} | Trust: ${params.baselineImage.trustAssessment?.category || 'N/A'} | SHA-256: ${params.baselineImage.sha256}`,
        { width: w },
      );
    }
    if (params.currentImage) {
      doc.fillColor(SLATE).font('Courier').fontSize(7.5).text(
        `Current  ${params.currentImage.id} | Upload: ${params.currentImage.serverUploadedAt} | Trust: ${params.currentImage.trustAssessment?.category || 'N/A'} | SHA-256: ${params.currentImage.sha256}`,
        { width: w },
      );
    }
    doc.moveDown(0.5);

    doc.fillColor(CRIMSON).font('Helvetica-Bold').fontSize(9.5).text(`Dispute Record (${params.dispute.status.toUpperCase()})`);
    doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(
      `Raised by ${params.dispute.raisedByName || params.dispute.raisedBy} (${params.dispute.raisedByRole}): ${params.dispute.reason}`,
      { width: w },
    );
    if (params.dispute.manualReviewRequested) {
      doc.fillColor('#92400E').font('Helvetica-Bold').fontSize(8.2).text('Manual Human Review Requested: YES');
    }
    doc.moveDown(0.4);

    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text(`All Party Comments (${params.comments.length})`);
    for (const c of params.comments) {
      doc.fillColor(SLATE).font('Helvetica').fontSize(8.5).text(
        `• ${c.authorName} (${c.authorRole}) [${c.createdAt || ''}]: ${c.body}`,
        { width: w },
      );
    }
  }, `Dispute Evidence Report — ${params.property.name}`);

  const outDir = params.isDemo
    ? path.resolve(process.cwd(), 'demo_data', 'reports')
    : path.resolve(process.cwd(), 'data', 'reports', params.property.id);
  fs.mkdirSync(outDir, { recursive: true });
  const storageKey = params.isDemo ? filename : `${params.property.id}/${filename}`;
  fs.writeFileSync(resolveConfinedPath(params.isDemo ? outDir : path.resolve(process.cwd(), 'data', 'reports'), storageKey), buf);
  const pdfSha256 = computeSha256(buf);
  const signed = createSignedFileUrl(params.isDemo ? 'demo_report' : 'report', storageKey, 3600 * 24 * 7);
  return { reportId, pdfSha256, downloadUrl: signed.url, shareExpiresAt: signed.expiresAt };
}
