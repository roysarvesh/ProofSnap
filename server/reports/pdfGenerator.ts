import PDFDocument from 'pdfkit';
import crypto from 'node:crypto';
import type { z } from 'zod';
import type { GenerateReportSchema } from '../validators/schemas';
import {
  createSignedFileUrl,
  readStoredFile,
  saveImmutableFile,
  storedFileExists,
} from '../security/evidenceStore';

type ReportInput = z.infer<typeof GenerateReportSchema>;

export interface GeneratedPdfReport {
  reportId: string;
  storageKey: string;
  pdfSha256: string;
  downloadUrl: string;
  shareExpiresAt: string;
  verificationStatus: 'verified' | 'flagged';
  unresolvedCount: number;
}

const NAVY = '#0F1E36';
const SLATE = '#4B5B70';
const MUTED = '#7A869A';
const EMERALD = '#157F56';
const BORDER = '#E2DED6';
const WARM_BG = '#F8F7F4';

function safeEmbedImage(
  doc: PDFKit.PDFDocument,
  kind: 'evidence' | 'heatmap',
  storageKey: string | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  caption: string,
) {
  doc.save();
  doc.rect(x, y, w, h).fillAndStroke('#F3F1EC', BORDER);
  if (storageKey && (storedFileExists(kind, storageKey) || storedFileExists('demo_image', storageKey))) {
    try {
      const actualKind = storedFileExists(kind, storageKey) ? kind : 'demo_image';
      const buf = readStoredFile(actualKind, storageKey);
      doc.image(buf, x + 2, y + 2, { fit: [w - 4, h - 4], align: 'center', valign: 'center' });
    } catch {
      doc.fillColor(MUTED).fontSize(8).text('Preview unavailable', x + 8, y + h / 2 - 4, { width: w - 16, align: 'center' });
    }
  } else {
    doc.fillColor(MUTED).fontSize(8).text('No image paired', x + 8, y + h / 2 - 4, { width: w - 16, align: 'center' });
  }
  doc.fillColor(SLATE).fontSize(9).text(caption, x, y + h + 5, { width: w, align: 'center' });
  doc.restore();
}

export async function generateInspectionPdfReport(input: ReportInput): Promise<GeneratedPdfReport> {
  const reportId = `rpt_${crypto.randomBytes(6).toString('hex')}`;
  const unresolvedCount = input.findings.filter(
    (f) => f.auditStatus !== 'pass' || f.classification === 'UNCERTAIN' || f.reviewStatus === 'disputed',
  ).length;
  const verificationStatus: 'verified' | 'flagged' =
    input.findings.some((f) => f.auditStatus === 'fail') || unresolvedCount > 0
      ? 'flagged'
      : 'verified';

  const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margin: 48,
      info: {
        Title: `ProofSnap Evidence Report — ${input.property.name}`,
        Author: 'ProofSnap 2.0 Evidence Intelligence',
        Subject: `Inspection ${input.inspection.id}`,
      },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageWidth = doc.page.width - 96;

    // Header Banner (Phone-Legible High-Contrast Layout)
    doc.rect(0, 0, doc.page.width, 96).fill(NAVY);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(20).text('ProofSnap 2.0', 44, 22);
    doc
      .fillColor('#C7D2E2')
      .font('Helvetica')
      .fontSize(10.5)
      .text('Neutral Rental Property Visual Evidence Report', 44, 48);

    doc
      .fillColor(verificationStatus === 'verified' ? '#6EE7B7' : '#FCD34D')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(
        verificationStatus === 'verified'
          ? 'VERIFICATION GATE: PASSED'
          : `VERIFICATION GATE: ${unresolvedCount} ITEM(S) FOR HUMAN REVIEW`,
        44,
        68,
        { width: pageWidth + 8 },
      );

    doc.y = 114;

    // Property & Inspection Metadata Block (Stacked, Zero Horizontal Overlap on Mobile Zoom)
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(16).text(input.inspection.title, 44, doc.y, {
      width: pageWidth + 8,
    });
    doc.moveDown(0.4);

    const metaTop = doc.y;
    const metaLines = [
      `Property: ${input.property.name}${input.property.unitNumber ? ` (${input.property.unitNumber})` : ''}`,
      `Address: ${input.property.address}`,
      `Inspection: ${input.inspection.id}  |  Type: ${input.inspection.type.replace('_', ' ').toUpperCase()}  |  Status: ${input.inspection.status.toUpperCase()} (v${input.inspection.version})`,
      `Evidence Count: ${input.images.length} Photo(s)  |  Findings: ${input.findings.length}  |  Disputes: ${input.disputes.length}  |  Comments: ${input.comments.length}`,
      `Generated (UTC): ${new Date().toISOString()}`,
    ];
    doc.rect(44, metaTop, pageWidth + 8, 108).fillAndStroke(WARM_BG, BORDER);
    doc.fillColor(SLATE).font('Helvetica').fontSize(10);
    let my = metaTop + 11;
    for (const line of metaLines) {
      doc.text(line, 56, my, { width: pageWidth - 16, lineGap: 1.5 });
      my = doc.y + 4;
    }

    doc.y = Math.max(metaTop + 120, my + 12);

    // Neutrality & Methodology Statement
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(11).text('Neutral Evidence Notice', 44, doc.y);
    doc.moveDown(0.25);
    doc
      .fillColor(SLATE)
      .font('Helvetica')
      .fontSize(9.5)
      .text(
        'This report compiles visual observations generated by ProofSnap computer vision and multimodal analysis. Observations document visible physical differences between timestamped photographs and do not establish legal liability or fault. Client capture timestamps (EXIF) are unverified metadata and are distinguished from server-generated upload timestamps and SHA-256 file hashes.',
        44,
        doc.y,
        { width: pageWidth + 8, lineGap: 2.5 },
      );

    if (input.inspection.summary) {
      doc.moveDown(0.6);
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(11).text('Executive Summary', 44, doc.y);
      doc.moveDown(0.25);
      doc.fillColor(SLATE).font('Helvetica').fontSize(10).text(input.inspection.summary, 44, doc.y, {
        width: pageWidth + 8,
        lineGap: 2.5,
      });
    }

    // Room-Wise Findings & Visual Comparisons
    const imageMap = new Map(input.images.map((i) => [i.id, i]));
    doc.moveDown(0.8);
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(12).text('Room-by-Room Visual Findings');
    doc.moveDown(0.4);

    for (const room of input.rooms) {
      const roomFindings = input.findings.filter((f) => f.roomId === room.id);
      if (doc.y > 620) doc.addPage();

      doc.fillColor(EMERALD).font('Helvetica-Bold').fontSize(10.5).text(`${room.name} (${room.roomType.replace('_', ' ')})`);
      doc.moveTo(48, doc.y + 2).lineTo(48 + pageWidth, doc.y + 2).strokeColor(BORDER).stroke();
      doc.moveDown(0.45);

      if (roomFindings.length === 0) {
        doc.fillColor(MUTED).font('Helvetica').fontSize(8.5).text('No visual findings recorded for this room yet.');
        doc.moveDown(0.6);
        continue;
      }

      for (const f of roomFindings) {
        if (doc.y > 410) doc.addPage();

        const baseImg = f.baselineImageId ? imageMap.get(f.baselineImageId) : undefined;
        const currImg = imageMap.get(f.currentImageId);

        doc
          .fillColor(NAVY)
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(`${f.surface} — ${f.classification.replace(/_/g, ' ')}`, 44, doc.y, {
            width: pageWidth + 8,
          });
        doc
          .fillColor(MUTED)
          .font('Helvetica')
          .fontSize(9.2)
          .text(
            `Confidence: ${Math.round(f.confidence * 100)}%  ·  SSIM: ${f.ssimScore.toFixed(3)}  ·  Alignment: ${f.alignmentStatus}  ·  Audit: ${f.auditStatus.toUpperCase()}  ·  Review: ${f.reviewStatus.toUpperCase()}`,
            44,
            doc.y + 2,
            { width: pageWidth + 8 },
          );
        doc.moveDown(0.3);
        doc.fillColor(SLATE).font('Helvetica').fontSize(10).text(f.observation, 44, doc.y, {
          width: pageWidth + 8,
          lineGap: 2,
        });

        if (f.uncertaintyNote) {
          doc.moveDown(0.2);
          doc
            .fillColor('#92400E')
            .font('Helvetica-Oblique')
            .fontSize(9.2)
            .text(`Uncertainty Note: ${f.uncertaintyNote}`, 44, doc.y, { width: pageWidth + 8 });
        }

        // Phone-Legible Large 2-Up Before/After + Full-Width Heatmap Layout
        const imgTop = doc.y + 10;
        const twoUpW = Math.floor((pageWidth - 4) / 2);
        const twoUpH = 148;
        safeEmbedImage(
          doc,
          'evidence',
          baseImg?.storageKey,
          44,
          imgTop,
          twoUpW,
          twoUpH,
          baseImg ? `Baseline (${baseImg.id})` : 'No Baseline Paired',
        );
        safeEmbedImage(
          doc,
          'evidence',
          currImg?.storageKey,
          44 + twoUpW + 12,
          imgTop,
          twoUpW,
          twoUpH,
          currImg ? `Current (${currImg.id})` : 'Current Capture',
        );

        let afterImagesY = imgTop + twoUpH + 24;
        if (f.heatmapStorageKey) {
          if (afterImagesY > 560) {
            doc.addPage();
            afterImagesY = 54;
          }
          safeEmbedImage(
            doc,
            'heatmap',
            f.heatmapStorageKey,
            44,
            afterImagesY,
            pageWidth + 8,
            136,
            'SSIM Structural Difference Heatmap (Highlighted Changed Regions)',
          );
          afterImagesY += 160;
        }

        doc.y = afterImagesY + 8;
      }
    }

    // Comments & Disputes Section
    if (doc.y > 580) doc.addPage();
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(12).text('Tenant & Landlord Review, Comments & Disputes');
    doc.moveDown(0.35);

    if (input.disputes.length > 0) {
      doc.fillColor('#991B1B').font('Helvetica-Bold').fontSize(9.5).text(`Disputed Findings (${input.disputes.length})`);
      doc.moveDown(0.2);
      for (const d of input.disputes) {
        doc
          .fillColor(SLATE)
          .font('Helvetica')
          .fontSize(8.5)
          .text(
            `• Finding ${d.findingId} [${d.status.toUpperCase()}] raised by ${d.raisedByRole}: ${d.reason}${d.resolutionNote ? ` — Resolution: ${d.resolutionNote}` : ''}`,
            { width: pageWidth },
          );
      }
      doc.moveDown(0.4);
    }

    if (input.comments.length > 0) {
      doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.5).text(`Recorded Comments (${input.comments.length})`);
      doc.moveDown(0.2);
      for (const c of input.comments) {
        doc
          .fillColor(SLATE)
          .font('Helvetica')
          .fontSize(8.5)
          .text(`• ${c.authorName} (${c.authorRole}): ${c.body}`, { width: pageWidth });
      }
      doc.moveDown(0.5);
    } else {
      doc.fillColor(MUTED).font('Helvetica').fontSize(8.5).text('No review comments logged.');
      doc.moveDown(0.5);
    }

    // Signatures & Acknowledgement Block
    if (doc.y > 620) doc.addPage();
    const sigTop = doc.y;
    doc.rect(48, sigTop, pageWidth, 68).fillAndStroke(WARM_BG, BORDER);
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(9).text('Acknowledgement & Signature Status', 60, sigTop + 10);
    doc.fillColor(SLATE).font('Helvetica').fontSize(8.5);
    doc.text(
      `Landlord / Manager: ${input.inspection.landlordSignedBy ? `Acknowledged (${input.inspection.landlordSignedAt || 'Recorded'})` : 'Pending acknowledgement'}`,
      60,
      sigTop + 28,
    );
    doc.text(
      `Tenant: ${input.inspection.tenantSignedBy ? `Acknowledged (${input.inspection.tenantSignedAt || 'Recorded'})` : 'Pending acknowledgement'}`,
      60,
      sigTop + 44,
    );
    doc.y = sigTop + 82;

    // Evidence Integrity Appendix
    if (doc.y > 580) doc.addPage();
    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(11).text('Evidence Integrity Manifest (SHA-256 & Timestamps)');
    doc.moveDown(0.25);
    if (input.manifestSha256) {
      doc
        .fillColor(EMERALD)
        .font('Courier')
        .fontSize(9)
        .text(`Sealed Manifest SHA-256:\n${input.manifestSha256}`, 44, doc.y, {
          width: pageWidth + 8,
        });
      doc.moveDown(0.35);
    }
    for (const img of input.images) {
      if (doc.y > 685) doc.addPage();
      doc
        .fillColor(SLATE)
        .font('Courier')
        .fontSize(8.5)
        .text(
          `${img.id} | ${img.surfaceTag}\nServer Upload: ${img.serverUploadedAt}${img.clientCapturedAt ? ` | Client EXIF: ${img.clientCapturedAt}` : ''}\nSHA-256: ${img.sha256}`,
          44,
          doc.y,
          { width: pageWidth + 8, lineGap: 1.5 },
        );
      doc.moveDown(0.3);
    }

    doc.end();
  });

  const storageKey = `${input.property.id}/${input.inspection.id}/${reportId}.pdf`;
  const saved = saveImmutableFile('report', storageKey, pdfBuffer);
  const signed = createSignedFileUrl('report', storageKey, 3600 * 24 * 7);

  return {
    reportId,
    storageKey,
    pdfSha256: saved.sha256,
    downloadUrl: signed.url,
    shareExpiresAt: signed.expiresAt,
    verificationStatus,
    unresolvedCount,
  };
}
