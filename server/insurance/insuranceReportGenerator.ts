import PDFDocument from 'pdfkit';
import fs from 'node:fs';
import crypto from 'node:crypto';
import type {
  InspectionImage,
  InsuranceClaimCase,
  Property,
} from '../../src/types/domain';
import {
  INSURANCE_PERIL_META,
  INSURANCE_STAGE_META,
  INSURANCE_TRIAGE_META,
} from '../../src/types/domain';
import {
  computeSha256,
  createSignedFileUrl,
  readStoredFile,
  resolveConfinedPath,
  saveImmutableFile,
  storedFileExists,
} from '../security/evidenceStore';
import { computeWebhookSignature } from '../annexure/annexureStore';

const NAVY = '#0F1E36';
const SLATE = '#42526E';
const MUTED = '#6B778C';
const EMERALD = '#157F56';
const CRIMSON = '#991B1B';
const BORDER = '#E2DED6';

function renderPdfToBuffer(
  build: (doc: PDFKit.PDFDocument) => void,
  title: string,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margin: 46,
      info: {
        Title: title,
        Author: 'ProofSnap 2.0 Insurance Verification Engine',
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

function tryLoadImageBuffer(
  storageKey: string | undefined,
  isDemo: boolean,
  demoImagesDir: string,
): Buffer | null {
  if (!storageKey) return null;
  try {
    const primaryKind = isDemo ? 'demo_image' : 'evidence';
    if (storedFileExists(primaryKind, storageKey)) {
      return readStoredFile(primaryKind, storageKey);
    }
    const altKind = isDemo ? 'evidence' : 'demo_image';
    if (storedFileExists(altKind, storageKey)) {
      return readStoredFile(altKind, storageKey);
    }
    const candidate = resolveConfinedPath(demoImagesDir, storageKey);
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate);
    }
  } catch {
    return null;
  }
  return null;
}

function extractKeyFromSignedUrl(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const k = new URL(url, 'http://localhost').searchParams.get('key');
    return k || undefined;
  } catch {
    return undefined;
  }
}

export async function generateInsuranceClaimPdfDossier(params: {
  claim: InsuranceClaimCase;
  property?: Property;
  baselineImage?: InspectionImage;
  fnolImage?: InspectionImage;
  demoImagesDir: string;
  demoReportsDir: string;
}): Promise<{
  reportId: string;
  filename: string;
  pdfSha256: string;
  downloadUrl: string;
  expiresAt: string;
}> {
  const { claim, property, baselineImage, fnolImage } = params;
  const isDemo = Boolean(claim.isDemo);
  const sig = claim.verificationSignals;

  const baseBuf = tryLoadImageBuffer(baselineImage?.storageKey, isDemo, params.demoImagesDir);
  const fnolBuf = tryLoadImageBuffer(fnolImage?.storageKey, isDemo, params.demoImagesDir);
  const heatKey = extractKeyFromSignedUrl(claim.heatmapUrl);
  const heatBuf = tryLoadImageBuffer(heatKey, isDemo, params.demoImagesDir);

  const fmtAmt = (n: number) =>
    `${claim.currency} ${Math.round(n).toLocaleString('en-IN')}`;

  const pdfBuffer = await renderPdfToBuffer((doc) => {
    // Top Header Banner
    doc.rect(0, 0, doc.page.width, isDemo ? 98 : 80).fill(NAVY);
    if (isDemo) {
      doc.rect(0, 0, doc.page.width, 20).fill('#92400E');
      doc
        .fillColor('#FEF3C7')
        .font('Helvetica-Bold')
        .fontSize(8)
        .text('DEMONSTRATION DATA - SIMULATED INSURANCE CLAIM DOSSIER', 46, 6, {
          width: doc.page.width - 92,
          align: 'center',
        });
    }
    const topY = isDemo ? 30 : 20;
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(15)
      .text(`Insurance FNOL Forensic Verification Dossier — ${claim.policyNumber}`, 46, topY, {
        width: doc.page.width - 92,
      });
    doc
      .fillColor('#C5D0E0')
      .font('Helvetica')
      .fontSize(9)
      .text(
        `${claim.insurerName}  |  Claim ID: ${claim.id}  |  ${property?.name || claim.propertyId}  |  Generated ${new Date().toISOString()}`,
        46,
        topY + 24,
        { width: doc.page.width - 92 },
      );

    let y = isDemo ? 116 : 98;

    // Executive Summary Grid
    const triageLabel = sig
      ? INSURANCE_TRIAGE_META[sig.triageRecommendation].label
      : 'Pending Verification';
    const triageColor =
      sig?.triageRecommendation === 'siu_fraud_hold'
        ? CRIMSON
        : sig?.triageRecommendation === 'fast_track_eligible'
          ? EMERALD
          : '#B45309';

    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('1. Claim & Exposure Summary', 46, y);
    y += 18;

    const rows: Array<[string, string, string, string]> = [
      ['Policy Number', claim.policyNumber, 'Claim Stage', INSURANCE_STAGE_META[claim.claimStage].label],
      ['Carrier / Insurer', claim.insurerName, 'Triage Verdict', triageLabel],
      ['Policyholder', claim.policyholderName, 'Claimed Amount', fmtAmt(claim.claimedAmount)],
      ['Peril Category', INSURANCE_PERIL_META[claim.perilType], 'Recommended Payout', fmtAmt(claim.recommendedPayout)],
      ['Coverage Limit', fmtAmt(claim.coverageLimit), 'Deductible', fmtAmt(claim.deductibleAmount)],
      [
        'Property & Room',
        `${property?.name || claim.propertyId} (${claim.roomLabel || 'Primary'})`,
        'Fraud Risk Signal',
        sig ? `${sig.fraudRiskScore} / 100` : 'Pending',
      ],
    ];

    for (const [k1, v1, k2, v2] of rows) {
      const rowStartY = y;
      doc.fillColor(MUTED).font('Helvetica').fontSize(9.2).text(k1, 46, rowStartY, { width: 92 });
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text(v1, 140, rowStartY, { width: 168 });
      const leftBottom = doc.y;
      doc.fillColor(MUTED).font('Helvetica').fontSize(9.2).text(k2, 316, rowStartY, { width: 102 });
      doc
        .fillColor(k2 === 'Triage Verdict' ? triageColor : NAVY)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(v2, 420, rowStartY, { width: 146 });
      const rightBottom = doc.y;
      y = Math.max(leftBottom, rightBottom) + 6;
    }

    y += 8;
    doc.moveTo(46, y).lineTo(doc.page.width - 46, y).strokeColor(BORDER).lineWidth(1).stroke();
    y += 14;

    // 2. Four-Pillar Forensic Evidence Verification
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('2. Four-Pillar Forensic Verification Signals', 46, y);
    y += 18;

    if (sig) {
      const pillars: Array<[string, string]> = [
        [
          'Pillar 1 — Controlled Capture:',
          sig.captureIntegrity === 'controlled_in_app'
            ? 'In-App Camera Pipeline Verified'
            : 'External Gallery Import (Elevated Scrutiny)',
        ],
        [
          'Pillar 2 — C2PA Provenance:',
          `${sig.c2paStatus.toUpperCase()} (Trust Category: ${sig.trustCategory})`,
        ],
        [
          'Pillar 3 — Pixel & EXIF Forensics:',
          `Provenance Score ${sig.trustScore}/100 | Copy-Move: ${sig.copyMoveSuspected ? 'DETECTED' : 'None'} | Software: ${sig.editingSoftwareDetected || 'None'} | EXIF Conflict: ${sig.exifTimestampConflict ? 'YES' : 'No'}`,
        ],
        [
          'Pillar 4 — SSIM Structural Delta:',
          `SSIM ${sig.ssimScore.toFixed(4)} | Alignment: ${sig.alignmentStatus} | Changed Regions: ${sig.changedRegionCount} | Lighting Delta: ${sig.lightingDelta}`,
        ],
      ];
      for (const [label, val] of pillars) {
        const pStartY = y;
        doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.2).text(label, 46, pStartY, { width: 168 });
        doc.fillColor(SLATE).font('Helvetica').fontSize(9.2).text(val, 216, pStartY, {
          width: doc.page.width - 262,
        });
        y = Math.max(pStartY + 16, doc.y + 6);
      }
    }

    y += 6;
    doc.moveTo(46, y).lineTo(doc.page.width - 46, y).strokeColor(BORDER).lineWidth(1).stroke();
    y += 14;

    // 3. Visual Evidence Comparison (Baseline vs FNOL vs SSIM Heatmap)
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(11)
      .text('3. Paired Visual Evidence & SSIM Structural Diff Heatmap', 46, y);
    y += 18;

    const imgWidth = 164;
    const imgHeight = 112;
    const panels: Array<{ label: string; buf: Buffer | null; hash?: string }> = [
      { label: `Pre-Policy Baseline (${baselineImage?.id || 'N/A'})`, buf: baseBuf, hash: baselineImage?.sha256 },
      { label: `FNOL Damage Photo (${fnolImage?.id || 'N/A'})`, buf: fnolBuf, hash: fnolImage?.sha256 },
      { label: `SSIM Diff Heatmap (${sig ? sig.ssimScore.toFixed(3) : 'N/A'})`, buf: heatBuf },
    ];

    panels.forEach((panel, idx) => {
      const x = 46 + idx * (imgWidth + 14);
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(8).text(panel.label, x, y, {
        width: imgWidth,
      });
      const boxY = y + 12;
      doc.rect(x, boxY, imgWidth, imgHeight).strokeColor(BORDER).lineWidth(0.75).stroke();
      if (panel.buf) {
        try {
          doc.image(panel.buf, x + 1, boxY + 1, {
            fit: [imgWidth - 2, imgHeight - 2],
            align: 'center',
            valign: 'center',
          });
        } catch {
          doc
            .fillColor(MUTED)
            .font('Helvetica')
            .fontSize(7.5)
            .text('Image format unsupported in PDF preview', x + 8, boxY + 48, { width: imgWidth - 16 });
        }
      } else {
        doc
          .fillColor(MUTED)
          .font('Helvetica')
          .fontSize(7.5)
          .text('Not attached', x + 8, boxY + 48, { width: imgWidth - 16, align: 'center' });
      }
      if (panel.hash) {
        doc
          .fillColor(MUTED)
          .font('Courier')
          .fontSize(6.5)
          .text(`SHA-256: ${panel.hash.slice(0, 22)}...`, x, boxY + imgHeight + 4, {
            width: imgWidth,
          });
      }
    });

    y += imgHeight + 34;

    // 4. Objective Engine Findings & Adjuster Decision
    if (y > 620) {
      doc.addPage();
      y = 50;
    }
    doc
      .fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(12)
      .text('4. Objective Forensic Findings & Adjuster Record', 46, y);
    y += 18;

    for (const line of (sig?.engineFindings || []).slice(0, 7)) {
      if (y > 685) {
        doc.addPage();
        y = 50;
      }
      doc
        .fillColor(SLATE)
        .font('Helvetica')
        .fontSize(9.5)
        .text(`• ${line}`, 50, y, { width: doc.page.width - 96, lineGap: 2 });
      y = doc.y + 5;
    }

    if (claim.adjusterDecision) {
      if (y > 660) {
        doc.addPage();
        y = 50;
      }
      y += 6;
      doc
        .fillColor(NAVY)
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(
          `Adjuster Decision: ${claim.adjusterDecision.decision.toUpperCase()}  |  Approved Payout: ${fmtAmt(claim.adjusterDecision.approvedPayout)}`,
          46,
          y,
          { width: doc.page.width - 92 },
        );
      y = doc.y + 5;
      doc
        .fillColor(SLATE)
        .font('Helvetica')
        .fontSize(9.2)
        .text(
          `Rationale: ${claim.adjusterDecision.rationale} (Recorded by ${claim.adjusterDecision.decidedByName} at ${claim.adjusterDecision.decidedAt})`,
          46,
          y,
          { width: doc.page.width - 92, lineGap: 2 },
        );
      y = doc.y + 10;
    }

    // Footer Advisory Disclosure (never collides with findings above)
    if (y > doc.page.height - 80) {
      doc.addPage();
    }
    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(8.5)
      .text(
        'Advisory Notice: ProofSnap forensic scores report objective metadata, provenance credential, pixel consistency, and structural SSIM signals to assist human claim adjusters and SIU teams. Absence of detected editing indicators does not constitute absolute proof of authenticity.',
        46,
        doc.page.height - 64,
        { width: doc.page.width - 92, lineGap: 1.5 },
      );
  }, `ProofSnap Insurance Verification Dossier ${claim.policyNumber}`);

  const reportId = `RPT-INS-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const filename = `insurance_dossier_${claim.id.replace(/[^a-zA-Z0-9_-]/g, '')}_${Date.now()}.pdf`;
  const pdfSha256 = computeSha256(pdfBuffer);

  if (isDemo) {
    fs.mkdirSync(params.demoReportsDir, { recursive: true });
    const full = resolveConfinedPath(params.demoReportsDir, filename);
    fs.writeFileSync(full, pdfBuffer);
    const signed = createSignedFileUrl('demo_report', filename, 3600 * 24 * 14);
    return {
      reportId,
      filename,
      pdfSha256,
      downloadUrl: signed.url,
      expiresAt: signed.expiresAt,
    };
  }

  saveImmutableFile('report', filename, pdfBuffer);
  const signed = createSignedFileUrl('report', filename, 3600 * 24 * 14);
  return {
    reportId,
    filename,
    pdfSha256,
    downloadUrl: signed.url,
    expiresAt: signed.expiresAt,
  };
}

export function buildCarrierWebhookPreview(params: {
  eventType: 'claim.siu_hold' | 'claim.fast_track' | 'claim.decided';
  claim?: InsuranceClaimCase;
}) {
  const claim = params.claim;
  const sig = claim?.verificationSignals;
  const body = {
    id: `evt_ins_${crypto.randomBytes(4).toString('hex')}`,
    event: params.eventType,
    apiVersion: '2026-12-01',
    createdAt: new Date().toISOString(),
    data: {
      claimId: claim?.id || 'CLM-INS-002',
      policyNumber: claim?.policyNumber || 'ICICI-LOMB-2026-55910',
      insurerName: claim?.insurerName || 'ICICI Lombard Bharat Griha (Demo Carrier)',
      propertyId: claim?.propertyId || 'PROP-005',
      perilType: claim?.perilType || 'structural_crack',
      currency: claim?.currency || 'INR',
      claimedAmount: claim?.claimedAmount ?? 420000,
      recommendedPayout: claim?.recommendedPayout ?? 0,
      claimStage: claim?.claimStage || 'siu_fraud_hold',
      forensics: {
        triageRecommendation: sig?.triageRecommendation || 'siu_fraud_hold',
        fraudRiskScore: sig?.fraudRiskScore ?? 100,
        c2paStatus: sig?.c2paStatus || 'synthetic_marker',
        captureIntegrity: sig?.captureIntegrity || 'imported_external',
        copyMoveSuspected: sig?.copyMoveSuspected ?? true,
        editingSoftwareDetected: sig?.editingSoftwareDetected || 'Adobe Photoshop 25.0 (Macintosh)',
        exifTimestampConflict: sig?.exifTimestampConflict ?? true,
        ssimScore: sig?.ssimScore ?? 0.91,
        fraudPreventedEstimate: sig?.fraudPreventedEstimate ?? 420000,
      },
      adjusterDecision: claim?.adjusterDecision || null,
    },
  };
  const payloadJson = JSON.stringify(body);
  const signature = computeWebhookSignature(payloadJson);
  return {
    headers: {
      'Content-Type': 'application/json',
      'X-ProofSnap-Event': params.eventType,
      'X-ProofSnap-Signature-256': `sha256=${signature}`,
    },
    body,
  };
}
