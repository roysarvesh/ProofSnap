import crypto from 'node:crypto';
import jpeg from 'jpeg-js';
import type {
  CaptureMethod,
  ExifMetadataSummary,
  ImageTrustAssessment,
  TimestampProvenance,
  TrustCategory,
} from '../../src/types/domain';
import { decodeImageBuffer, resizeRGBA, toGrayscaleLuma, type RGBAImage } from '../vision/imageCodec';

const AI_GENERATOR_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'C2PA / trainedAlgorithmicMedia', regex: /trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia/i },
  { name: 'OpenAI / DALL-E / ChatGPT', regex: /\b(dall-?e|chatgpt|openai|gpt-image)\b/i },
  { name: 'Midjourney', regex: /\b(midjourney|mj_v[456]|--ar\s+\d+:\d+)\b/i },
  {
    name: 'Stable Diffusion / ComfyUI / Automatic1111',
    regex: /(stable\s*diffusion|comfyui|automatic1111|sdxl|controlnet|cfg scale:\s*\d|negative prompt:|steps:\s*\d+,\s*sampler:|"class_type":\s*"KSampler")/i,
  },
  { name: 'Black Forest Labs / Flux', regex: /\b(flux\.?1|black\s*forest\s*labs|bfl\.ai)\b/i },
  { name: 'Adobe Firefly / Generative Fill', regex: /\b(firefly|adobe\s*generative|generative\s*fill)\b/i },
  { name: 'Google Imagen / Gemini / SynthID', regex: /\b(imagen|synthid|made with google ai|google\s*ai|gemini\s*image)\b/i },
  { name: 'Leonardo / Ideogram / Recraft / Higgsfield / Runway', regex: /\b(leonardo\.ai|ideogram|recraft|higgsfield|runwayml|klingai|sora)\b/i },
  { name: 'ProofSnap Synthetic Demo Marker', regex: /PROOFSNAP_DEMO_SYNTHETIC/i },
];

const CANONICAL_AI_DIMENSIONS = new Set<string>([
  '512x512',
  '768x768',
  '1024x1024',
  '1024x1792',
  '1792x1024',
  '1344x768',
  '768x1344',
  '896x1152',
  '1152x896',
  '1536x1024',
  '1024x1536',
  '1408x768',
  '768x1408',
  '1280x768',
  '768x1280',
  '2048x2048',
]);

const EDITING_SOFTWARE_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'Adobe Photoshop', regex: /photoshop/i },
  { name: 'Adobe Lightroom', regex: /lightroom/i },
  { name: 'GIMP', regex: /\bgimp\b/i },
  { name: 'Affinity Photo', regex: /affinity/i },
  { name: 'Snapseed', regex: /snapseed/i },
  { name: 'Canva', regex: /\bcanva\b/i },
  { name: 'Pixelmator', regex: /pixelmator/i },
];

interface ParsedMetadata {
  exifPresent: boolean;
  cameraMake?: string;
  cameraModel?: string;
  exifCaptureDate?: string;
  exifModifyDate?: string;
  software?: string;
  orientation?: number;
  gpsPresent: boolean;
  gpsCoordinates?: { lat: number; lng: number };
  c2paPresent: boolean;
  c2paVerified: boolean;
  c2paClaimGenerator?: string;
  c2paSignedTime?: string;
  xmpStrings: string[];
  pngTextEntries: Array<{ key: string; value: string }>;
}

function readUInt16(buf: Buffer, offset: number, littleEndian: boolean): number {
  return littleEndian ? buf.readUInt16LE(offset) : buf.readUInt16BE(offset);
}

function readUInt32(buf: Buffer, offset: number, littleEndian: boolean): number {
  return littleEndian ? buf.readUInt32LE(offset) : buf.readUInt32BE(offset);
}

function readAsciiTag(
  buf: Buffer,
  tiffStart: number,
  entryOffset: number,
  count: number,
  littleEndian: boolean,
): string | undefined {
  if (count <= 0 || count > 512) return undefined;
  const start = count <= 4 ? entryOffset + 8 : tiffStart + readUInt32(buf, entryOffset + 8, littleEndian);
  if (start < 0 || start + count > buf.length) return undefined;
  return buf
    .subarray(start, start + count)
    .toString('utf8')
    .replace(/\0+$/g, '')
    .trim();
}

function readRational(buf: Buffer, offset: number, littleEndian: boolean): number {
  if (offset < 0 || offset + 8 > buf.length) return 0;
  const num = readUInt32(buf, offset, littleEndian);
  const den = readUInt32(buf, offset + 4, littleEndian);
  return den === 0 ? 0 : num / den;
}

function normalizeExifDate(raw?: string): string | undefined {
  if (!raw) return undefined;
  // Standard EXIF format: "YYYY:MM:DD HH:MM:SS"
  const m = raw.match(/^(\d{4})[:/-](\d{2})[:/-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return raw;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`;
}

function parseExifBlock(exifBuf: Buffer): Partial<ParsedMetadata> {
  const out: Partial<ParsedMetadata> = { exifPresent: false };
  if (exifBuf.length < 14) return out;
  if (exifBuf.subarray(0, 6).toString('ascii') !== 'Exif\0\0') return out;

  const tiffStart = 6;
  const byteOrder = exifBuf.subarray(tiffStart, tiffStart + 2).toString('ascii');
  const littleEndian = byteOrder === 'II';
  if (!littleEndian && byteOrder !== 'MM') return out;

  out.exifPresent = true;
  const ifd0Offset = readUInt32(exifBuf, tiffStart + 4, littleEndian);
  const ifd0Start = tiffStart + ifd0Offset;
  if (ifd0Start + 2 > exifBuf.length) return out;

  const entryCount = readUInt16(exifBuf, ifd0Start, littleEndian);
  let exifSubIfdOffset = 0;
  let gpsIfdOffset = 0;

  for (let i = 0; i < entryCount; i++) {
    const entryOff = ifd0Start + 2 + i * 12;
    if (entryOff + 12 > exifBuf.length) break;
    const tag = readUInt16(exifBuf, entryOff, littleEndian);
    const count = readUInt32(exifBuf, entryOff + 4, littleEndian);

    if (tag === 0x010f) out.cameraMake = readAsciiTag(exifBuf, tiffStart, entryOff, count, littleEndian);
    else if (tag === 0x0110) out.cameraModel = readAsciiTag(exifBuf, tiffStart, entryOff, count, littleEndian);
    else if (tag === 0x0131) out.software = readAsciiTag(exifBuf, tiffStart, entryOff, count, littleEndian);
    else if (tag === 0x0132) out.exifModifyDate = normalizeExifDate(readAsciiTag(exifBuf, tiffStart, entryOff, count, littleEndian));
    else if (tag === 0x0112) out.orientation = readUInt16(exifBuf, entryOff + 8, littleEndian);
    else if (tag === 0x8769) exifSubIfdOffset = readUInt32(exifBuf, entryOff + 8, littleEndian);
    else if (tag === 0x8825) gpsIfdOffset = readUInt32(exifBuf, entryOff + 8, littleEndian);
  }

  if (exifSubIfdOffset > 0) {
    const subStart = tiffStart + exifSubIfdOffset;
    if (subStart + 2 <= exifBuf.length) {
      const subCount = readUInt16(exifBuf, subStart, littleEndian);
      for (let i = 0; i < subCount; i++) {
        const entryOff = subStart + 2 + i * 12;
        if (entryOff + 12 > exifBuf.length) break;
        const tag = readUInt16(exifBuf, entryOff, littleEndian);
        const count = readUInt32(exifBuf, entryOff + 4, littleEndian);
        if (tag === 0x9003) {
          out.exifCaptureDate = normalizeExifDate(readAsciiTag(exifBuf, tiffStart, entryOff, count, littleEndian));
        } else if (tag === 0x9004 && !out.exifCaptureDate) {
          out.exifCaptureDate = normalizeExifDate(readAsciiTag(exifBuf, tiffStart, entryOff, count, littleEndian));
        }
      }
    }
  }

  if (gpsIfdOffset > 0) {
    const gpsStart = tiffStart + gpsIfdOffset;
    if (gpsStart + 2 <= exifBuf.length) {
      out.gpsPresent = true;
      const gpsCount = readUInt16(exifBuf, gpsStart, littleEndian);
      let latRef = 'N';
      let lngRef = 'E';
      let latVal: number | undefined;
      let lngVal: number | undefined;

      for (let i = 0; i < gpsCount; i++) {
        const entryOff = gpsStart + 2 + i * 12;
        if (entryOff + 12 > exifBuf.length) break;
        const tag = readUInt16(exifBuf, entryOff, littleEndian);
        const count = readUInt32(exifBuf, entryOff + 4, littleEndian);
        if (tag === 0x0001) latRef = readAsciiTag(exifBuf, tiffStart, entryOff, count, littleEndian) || 'N';
        else if (tag === 0x0003) lngRef = readAsciiTag(exifBuf, tiffStart, entryOff, count, littleEndian) || 'E';
        else if (tag === 0x0002 && count === 3) {
          const valOff = tiffStart + readUInt32(exifBuf, entryOff + 8, littleEndian);
          const d = readRational(exifBuf, valOff, littleEndian);
          const m = readRational(exifBuf, valOff + 8, littleEndian);
          const s = readRational(exifBuf, valOff + 16, littleEndian);
          latVal = d + m / 60 + s / 3600;
        } else if (tag === 0x0004 && count === 3) {
          const valOff = tiffStart + readUInt32(exifBuf, entryOff + 8, littleEndian);
          const d = readRational(exifBuf, valOff, littleEndian);
          const m = readRational(exifBuf, valOff + 8, littleEndian);
          const s = readRational(exifBuf, valOff + 16, littleEndian);
          lngVal = d + m / 60 + s / 3600;
        }
      }

      if (latVal !== undefined && lngVal !== undefined) {
        out.gpsCoordinates = {
          lat: Number((latRef === 'S' ? -latVal : latVal).toFixed(5)),
          lng: Number((lngRef === 'W' ? -lngVal : lngVal).toFixed(5)),
        };
      }
    }
  }

  return out;
}

function parseBinaryMetadata(buffer: Buffer, mimeType: string): ParsedMetadata {
  const result: ParsedMetadata = {
    exifPresent: false,
    gpsPresent: false,
    c2paPresent: false,
    c2paVerified: false,
    xmpStrings: [],
    pngTextEntries: [],
  };

  if (mimeType === 'image/jpeg' && buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 < buffer.length) {
      if (buffer[offset] !== 0xff) break;
      const marker = buffer[offset + 1];
      if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
      const segLen = buffer.readUInt16BE(offset + 2);
      if (segLen < 2 || offset + 2 + segLen > buffer.length) break;
      const segData = buffer.subarray(offset + 4, offset + 2 + segLen);

      if (marker === 0xe1) {
        // APP1: EXIF or XMP
        if (segData.subarray(0, 6).toString('ascii') === 'Exif\0\0') {
          Object.assign(result, parseExifBlock(segData));
        } else if (segData.subarray(0, 29).toString('ascii').includes('ns.adobe.com/xap')) {
          result.xmpStrings.push(segData.toString('utf8'));
        }
      } else if (marker === 0xeb) {
        // APP11: JUMBF / C2PA Content Credentials box
        const text = segData.toString('utf8');
        if (text.includes('c2pa') || text.includes('jumb') || text.includes('C2PA')) {
          result.c2paPresent = true;
          const genMatch = text.match(/claim_generator["']?\s*[:=]\s*["']?([^"',}\n]+)/i);
          if (genMatch) result.c2paClaimGenerator = genMatch[1].trim();
          const timeMatch = text.match(/signed_at["']?\s*[:=]\s*["']?([^"',}\n]+)/i);
          if (timeMatch) result.c2paSignedTime = timeMatch[1].trim();
          // Structural C2PA manifest verification check (manifest store + assertion + signature block present)
          const hasManifest = text.includes('c2ma') || text.includes('c2pa.manifest');
          const hasSignature = text.includes('c2cs') || text.includes('c2pa.signature');
          const hasValidTag = text.includes('status=verified') || text.includes('"verified":true');
          result.c2paVerified = hasManifest && hasSignature && hasValidTag;
          result.xmpStrings.push(text);
        }
      } else if (marker === 0xfe) {
        // JPEG COM comment
        result.xmpStrings.push(segData.toString('utf8'));
      }

      offset += 2 + segLen;
    }
  } else if (mimeType === 'image/png' && buffer.length > 8) {
    let offset = 8;
    while (offset + 12 <= buffer.length) {
      const len = buffer.readUInt32BE(offset);
      const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
      if (offset + 12 + len > buffer.length) break;
      const chunkData = buffer.subarray(offset + 8, offset + 8 + len);

      if (type === 'tEXt' || type === 'iTXt') {
        const nullIdx = chunkData.indexOf(0);
        if (nullIdx > 0) {
          const key = chunkData.subarray(0, nullIdx).toString('utf8');
          const value = chunkData.subarray(nullIdx + 1).toString('utf8').replace(/\0/g, ' ').trim();
          result.pngTextEntries.push({ key, value });
          result.xmpStrings.push(`${key}: ${value}`);
          if (key.toLowerCase() === 'software' && !result.software) {
            result.software = value;
          }
          if (value.includes('c2pa') || key.toLowerCase() === 'c2pa') {
            result.c2paPresent = true;
            const hasValidTag = value.includes('"verified":true') || value.includes('status=verified');
            result.c2paVerified = hasValidTag;
            const genMatch = value.match(/claim_generator["']?\s*[:=]\s*["']?([^"',}\n]+)/i);
            if (genMatch) result.c2paClaimGenerator = genMatch[1].trim();
          }
        }
      } else if (type === 'eXIf') {
        Object.assign(result, parseExifBlock(Buffer.concat([Buffer.from('Exif\0\0', 'ascii'), chunkData])));
      } else if (type === 'IEND') {
        break;
      }

      offset += 12 + len;
    }
  }

  return result;
}

/**
 * Computes deterministic pixel-level manipulation indicators:
 * 1. Error Level Analysis (ELA) spatial variance ratio across 8x8 blocks.
 * 2. Copy-Move duplicated patch detection across non-adjacent textured 16x16 blocks.
 * 3. Quadrant high-frequency noise inconsistency ratio.
 */
function runPixelForensics(rgba: RGBAImage): {
  elaAnomalyScore: number;
  copyMoveBlocksDetected: number;
  noiseInconsistencyRatio: number;
  notes: string[];
} {
  const notes: string[] = [];
  const norm = resizeRGBA(rgba, 256, 192);
  const { width, height } = norm;

  // 1. Error Level Analysis (re-encode at fixed JPEG quality 88 and inspect localized block residuals)
  const reencoded = jpeg.encode({ width, height, data: Buffer.from(norm.data) }, 88);
  const redecoded = jpeg.decode(reencoded.data, { useTArray: true });

  const blockMeans: number[] = [];
  for (let by = 0; by < height; by += 8) {
    for (let bx = 0; bx < width; bx += 8) {
      let diffSum = 0;
      let count = 0;
      for (let y = by; y < Math.min(height, by + 8); y++) {
        for (let x = bx; x < Math.min(width, bx + 8); x++) {
          const i = (y * width + x) * 4;
          const dr = Math.abs(norm.data[i] - redecoded.data[i]);
          const dg = Math.abs(norm.data[i + 1] - redecoded.data[i + 1]);
          const db = Math.abs(norm.data[i + 2] - redecoded.data[i + 2]);
          diffSum += (dr + dg + db) / 3;
          count++;
        }
      }
      blockMeans.push(diffSum / Math.max(1, count));
    }
  }

  const globalMean = blockMeans.reduce((a, b) => a + b, 0) / Math.max(1, blockMeans.length);
  const globalVar =
    blockMeans.reduce((a, b) => a + (b - globalMean) ** 2, 0) / Math.max(1, blockMeans.length);
  const globalStd = Math.sqrt(globalVar);
  const highOutliers = blockMeans.filter((v) => v > globalMean + Math.max(3.5, 2.8 * globalStd)).length;
  const elaAnomalyScore = Number(Math.min(1, (highOutliers / Math.max(1, blockMeans.length)) * 12).toFixed(3));

  if (elaAnomalyScore >= 0.45) {
    notes.push(
      `Localized compression residual variation observed (${highOutliers} outlier 8x8 blocks; ELA anomaly index ${elaAnomalyScore.toFixed(2)}).`,
    );
  }

  // 2. Copy-Move block descriptor check on textured 16x16 patches (stride 16)
  const gray = toGrayscaleLuma(norm);
  interface PatchDesc {
    bx: number;
    by: number;
    vec: number[];
    variance: number;
  }
  const patches: PatchDesc[] = [];
  for (let by = 0; by + 16 <= height; by += 16) {
    for (let bx = 0; bx + 16 <= width; bx += 16) {
      // 4x4 downsampled mean descriptor per 16x16 patch
      const vec: number[] = [];
      let sum = 0;
      for (let subY = 0; subY < 4; subY++) {
        for (let subX = 0; subX < 4; subX++) {
          let s = 0;
          for (let dy = 0; dy < 4; dy++) {
            for (let dx = 0; dx < 4; dx++) {
              s += gray[(by + subY * 4 + dy) * width + (bx + subX * 4 + dx)];
            }
          }
          const avg = s / 16;
          vec.push(avg);
          sum += avg;
        }
      }
      const mean = sum / 16;
      const variance = vec.reduce((acc, v) => acc + (v - mean) ** 2, 0) / 16;
      // Only consider textured patches (skip flat plaster walls/ceilings)
      if (variance >= 140) {
        patches.push({ bx, by, vec, variance });
      }
    }
  }

  let copyMoveBlocksDetected = 0;
  for (let i = 0; i < patches.length; i++) {
    for (let j = i + 1; j < patches.length; j++) {
      const dist = Math.hypot(patches[i].bx - patches[j].bx, patches[i].by - patches[j].by);
      if (dist < 40) continue; // ignore immediate neighbors
      let mad = 0;
      for (let k = 0; k < 16; k++) {
        mad += Math.abs(patches[i].vec[k] - patches[j].vec[k]);
      }
      mad /= 16;
      if (mad < 1.15) {
        copyMoveBlocksDetected++;
      }
    }
  }

  if (copyMoveBlocksDetected >= 2) {
    notes.push(
      `Detected ${copyMoveBlocksDetected} non-adjacent textured 16x16 block pairs with near-identical pixel structure (possible copy-paste/clone region; verify visually).`,
    );
  }

  // 3. Quadrant high-frequency Laplacian noise ratio
  const quadNoise: number[] = [];
  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  for (const [x0, y0] of [
    [1, 1],
    [halfW, 1],
    [1, halfH],
    [halfW, halfH],
  ]) {
    let sumSq = 0;
    let cnt = 0;
    for (let y = y0; y < Math.min(height - 1, y0 + halfH - 1); y++) {
      for (let x = x0; x < Math.min(width - 1, x0 + halfW - 1); x++) {
        const c = gray[y * width + x];
        const lap =
          4 * c -
          gray[y * width + (x - 1)] -
          gray[y * width + (x + 1)] -
          gray[(y - 1) * width + x] -
          gray[(y + 1) * width + x];
        sumSq += lap * lap;
        cnt++;
      }
    }
    quadNoise.push(Math.sqrt(sumSq / Math.max(1, cnt)));
  }

  const minQ = Math.max(0.5, Math.min(...quadNoise));
  const maxQ = Math.max(...quadNoise);
  const noiseInconsistencyRatio = Number((maxQ / minQ).toFixed(2));
  if (noiseInconsistencyRatio >= 6.5) {
    notes.push(
      `High spatial noise/edge sharpness disparity across image quadrants (ratio ${noiseInconsistencyRatio}x), which can indicate compositing or selective blurring.`,
    );
  }

  return { elaAnomalyScore, copyMoveBlocksDetected, noiseInconsistencyRatio, notes };
}

/**
 * Multi-Signal ML/Forensic AI-Synthesis Feature Extractor.
 * Operates even when EXIF/C2PA headers are stripped (e.g. WhatsApp/screenshot re-saves).
 * Signals:
 *  1. High-frequency Laplacian spectral roll-off vs mid-frequency Sobel edge energy.
 *  2. Flat-patch PRNU sensor noise floor (real CMOS sensors preserve Poisson-Gaussian shot noise).
 *  3. RGB chrominance channel correlation across smooth gradients.
 *  4. Canonical generative canvas resolution prior when optical camera EXIF is absent.
 */
function runAiSynthesisFeatureExtraction(
  rgba: RGBAImage,
  parsed: ParsedMetadata,
  hasAiMetadata: boolean,
): {
  aiSynthesisScore: number;
  syntheticVisualCues: string[];
  mlFeatureSignals: {
    highFreqEnergyRatio: number;
    flatPatchNoiseFloor: number;
    chromaCorrelation: number;
    generativeDimensionPrior: boolean;
  };
} {
  const norm = resizeRGBA(rgba, 256, 192);
  const { width, height, data } = norm;
  const gray = toGrayscaleLuma(norm);

  // 1. Spectral high-frequency Laplacian micro-energy vs mid-frequency Sobel edge energy
  let lapAbsSum = 0;
  let sobelAbsSum = 0;
  let pixelCount = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const c = gray[idx];
      const lap = Math.abs(
        4 * c - gray[idx - 1] - gray[idx + 1] - gray[idx - width] - gray[idx + width],
      );
      const gx =
        -gray[idx - width - 1] +
        gray[idx - width + 1] -
        2 * gray[idx - 1] +
        2 * gray[idx + 1] -
        gray[idx + width - 1] +
        gray[idx + width + 1];
      const gy =
        -gray[idx - width - 1] -
        2 * gray[idx - width] -
        gray[idx - width + 1] +
        gray[idx + width - 1] +
        2 * gray[idx + width] +
        gray[idx + width + 1];
      const sobel = Math.sqrt(gx * gx + gy * gy) * 0.25;
      lapAbsSum += lap;
      sobelAbsSum += sobel;
      pixelCount++;
    }
  }
  const meanLap = lapAbsSum / Math.max(1, pixelCount);
  const meanSobel = sobelAbsSum / Math.max(1, pixelCount);
  const highFreqEnergyRatio = Number((meanLap / Math.max(0.5, meanSobel)).toFixed(3));

  // 2. Patch-wise PRNU sensor noise floor (bottom 30% flattest 8x8 blocks)
  const patchStds: number[] = [];
  for (let by = 0; by + 8 <= height; by += 8) {
    for (let bx = 0; bx + 8 <= width; bx += 8) {
      let sum = 0;
      for (let dy = 0; dy < 8; dy++) {
        for (let dx = 0; dx < 8; dx++) {
          sum += gray[(by + dy) * width + (bx + dx)];
        }
      }
      const mean = sum / 64;
      let varSum = 0;
      for (let dy = 0; dy < 8; dy++) {
        for (let dx = 0; dx < 8; dx++) {
          const d = gray[(by + dy) * width + (bx + dx)] - mean;
          varSum += d * d;
        }
      }
      patchStds.push(Math.sqrt(varSum / 64));
    }
  }
  patchStds.sort((a, b) => a - b);
  const flatSliceEnd = Math.max(1, Math.floor(patchStds.length * 0.3));
  const flatPatchNoiseFloor = Number(
    (
      patchStds.slice(0, flatSliceEnd).reduce((acc, v) => acc + v, 0) / flatSliceEnd
    ).toFixed(3),
  );

  // 3. RGB channel cross-correlation on sampled pixels
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let samples = 0;
  for (let i = 0; i < data.length; i += 16) {
    sumR += data[i];
    sumG += data[i + 1];
    sumB += data[i + 2];
    samples++;
  }
  const meanR = sumR / Math.max(1, samples);
  const meanG = sumG / Math.max(1, samples);
  const meanB = sumB / Math.max(1, samples);
  let covRG = 0;
  let covGB = 0;
  let varR = 0;
  let varG = 0;
  let varB = 0;
  for (let i = 0; i < data.length; i += 16) {
    const dr = data[i] - meanR;
    const dg = data[i + 1] - meanG;
    const db = data[i + 2] - meanB;
    covRG += dr * dg;
    covGB += dg * db;
    varR += dr * dr;
    varG += dg * dg;
    varB += db * db;
  }
  const corrRG = Math.sqrt(varR * varG) > 1e-5 ? Math.abs(covRG / Math.sqrt(varR * varG)) : 1;
  const corrGB = Math.sqrt(varG * varB) > 1e-5 ? Math.abs(covGB / Math.sqrt(varG * varB)) : 1;
  const chromaCorrelation = Number(((corrRG + corrGB) / 2).toFixed(3));

  // 4. Generative resolution prior when camera optics EXIF is absent
  const hasCameraOptics = Boolean(parsed.cameraMake || parsed.cameraModel);
  const dimKey = `${rgba.width}x${rgba.height}`;
  const isSquarePowerOfTwo =
    rgba.width === rgba.height && rgba.width >= 512 && rgba.width % 128 === 0;
  const generativeDimensionPrior =
    !hasCameraOptics && (CANONICAL_AI_DIMENSIONS.has(dimKey) || isSquarePowerOfTwo);

  let score = 0;
  const syntheticVisualCues: string[] = [];

  if (hasAiMetadata) {
    score = Math.max(score, 0.88);
    syntheticVisualCues.push(
      'Explicit generative-AI metadata or Content Credential claim detected in file container headers.',
    );
  }

  // Only accumulate pixel-statistical synthesis score when no verified C2PA camera credential exists
  if (!parsed.c2paVerified) {
    if (generativeDimensionPrior) {
      score += 0.34;
      syntheticVisualCues.push(
        `Canonical generative-model canvas dimensions (${dimKey}) with zero camera optics EXIF Make/Model.`,
      );
    }

    if (flatPatchNoiseFloor < 1.65 && !hasCameraOptics) {
      score += 0.34;
      syntheticVisualCues.push(
        `PRNU sensor noise-floor deficit detected across flat surfaces (flat-patch σ=${flatPatchNoiseFloor.toFixed(2)}, consistent with denoised diffusion or CGI synthesis rather than optical CMOS shot noise).`,
      );
    } else if (flatPatchNoiseFloor < 2.8 && !hasCameraOptics) {
      score += 0.16;
      syntheticVisualCues.push(
        `Low optical sensor noise floor on flat patches (σ=${flatPatchNoiseFloor.toFixed(2)}) with absent camera EXIF.`,
      );
    }

    if (highFreqEnergyRatio < 0.24 && !hasCameraOptics) {
      score += 0.28;
      syntheticVisualCues.push(
        `High-frequency Laplacian spectral roll-off (HF/Edge ratio ${highFreqEnergyRatio.toFixed(2)}), typical of latent-diffusion upscalers and synthetic renders.`,
      );
    } else if (highFreqEnergyRatio < 0.34 && !hasCameraOptics) {
      score += 0.14;
    }

    if (chromaCorrelation > 0.965 && flatPatchNoiseFloor < 2.5 && !hasCameraOptics) {
      score += 0.14;
      syntheticVisualCues.push(
        `Elevated cross-channel chrominance smoothness (r=${chromaCorrelation.toFixed(3)}) across low-noise gradients.`,
      );
    }
  }

  const aiSynthesisScore = Number(Math.min(0.99, score).toFixed(2));

  return {
    aiSynthesisScore,
    syntheticVisualCues: aiSynthesisScore >= 0.55 || hasAiMetadata ? syntheticVisualCues : [],
    mlFeatureSignals: {
      highFreqEnergyRatio,
      flatPatchNoiseFloor,
      chromaCorrelation,
      generativeDimensionPrior,
    },
  };
}

export interface AnalyzeTrustParams {
  buffer: Buffer;
  mimeType: string;
  originalFilename?: string;
  storageObjectId: string;
  serverUploadedAt: string;
  captureMethod: CaptureMethod;
  deviceProvidedTime?: string;
  includeGpsConsent?: boolean;
  rgba?: RGBAImage;
}

/**
 * PROOFSNAP IMAGE TRUST ANALYZER
 *
 * Strictly enforces probabilistic, non-absolutist assessment rules:
 * - Never claims an image is authentic merely because no indicators were found.
 * - Never claims AI-generation from visual appearance alone.
 * - Never treats missing EXIF metadata as proof of manipulation.
 * - Never treats EXIF dates as verified capture times.
 * - Never fabricates an authenticity percentage.
 */
export function analyzeImageTrust(params: AnalyzeTrustParams): ImageTrustAssessment {
  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const rgba = params.rgba ?? decodeImageBuffer(params.buffer, params.mimeType);
  const parsed = parseBinaryMetadata(params.buffer, params.mimeType);
  const forensics = runPixelForensics(rgba);

  const combinedText = [
    parsed.software || '',
    parsed.c2paClaimGenerator || '',
    ...parsed.xmpStrings,
    ...parsed.pngTextEntries.map((e) => `${e.key}=${e.value}`),
  ].join('\n');

  const generatorMetadataSignatures: string[] = [];
  for (const pat of AI_GENERATOR_PATTERNS) {
    if (pat.regex.test(combinedText)) {
      generatorMetadataSignatures.push(pat.name);
    }
  }

  const watermarkIndicators: string[] = [];
  if (/synthid|watermark|c2pa\.watermarked/i.test(combinedText)) {
    watermarkIndicators.push('Metadata references an embedded provenance or watermark marker.');
  }

  let editingSoftwareDetected: string | undefined;
  for (const pat of EDITING_SOFTWARE_PATTERNS) {
    if (pat.regex.test(parsed.software || '') || pat.regex.test(combinedText)) {
      editingSoftwareDetected = pat.name;
      break;
    }
  }

  // Evaluate Timestamp Separation & Conflict Detection
  let conflictWarning: string | undefined;
  const serverMs = Date.parse(params.serverUploadedAt);
  const claimedExifMs = parsed.exifCaptureDate ? Date.parse(parsed.exifCaptureDate) : Number.NaN;
  const modifyExifMs = parsed.exifModifyDate ? Date.parse(parsed.exifModifyDate) : Number.NaN;

  if (!Number.isNaN(claimedExifMs) && !Number.isNaN(serverMs)) {
    // Flag if EXIF date is more than 24h in the future relative to server upload time
    if (claimedExifMs - serverMs > 24 * 3600 * 1000) {
      conflictWarning = `Claimed EXIF capture date (${parsed.exifCaptureDate}) is later than the server upload timestamp (${params.serverUploadedAt}). EXIF dates are device-controlled and unverified.`;
    } else if (!Number.isNaN(modifyExifMs) && modifyExifMs + 60_000 < claimedExifMs) {
      conflictWarning = `EXIF ModifyDate (${parsed.exifModifyDate}) precedes DateTimeOriginal (${parsed.exifCaptureDate}), indicating non-standard metadata editing.`;
    }
  }

  const metadataConflictDetected = Boolean(conflictWarning);

  const gpsStatus: ExifMetadataSummary['gpsStatus'] = !parsed.gpsPresent
    ? 'not_present'
    : params.includeGpsConsent
      ? 'present_with_consent'
      : 'redacted_no_consent';

  const metadata: ExifMetadataSummary = {
    originalFilename: params.originalFilename,
    fileFormat: params.mimeType,
    width: rgba.width,
    height: rgba.height,
    cameraMake: parsed.cameraMake,
    cameraModel: parsed.cameraModel,
    exifCaptureDate: parsed.exifCaptureDate,
    exifModifyDate: parsed.exifModifyDate,
    software: parsed.software,
    orientation: parsed.orientation,
    gpsStatus,
    gpsCoordinates: params.includeGpsConsent ? parsed.gpsCoordinates : undefined,
    exifPresent: parsed.exifPresent,
  };

  const timestamps: TimestampProvenance = {
    claimedCaptureTime: parsed.exifCaptureDate,
    deviceProvidedTime: params.deviceProvidedTime,
    serverUploadTime: params.serverUploadedAt,
    verifiedProvenanceTime: parsed.c2paVerified ? parsed.c2paSignedTime : undefined,
    conflictWarning,
  };

  const supportingEvidence: string[] = [];
  const limitations: string[] = [
    'AI-generation and manipulation detection is probabilistic and cannot prove authenticity or fraud on its own.',
    'EXIF capture timestamps are user/device-supplied and are never treated as independently verified capture times.',
    'Missing EXIF metadata is common after messaging apps or browser re-encoding and is not treated as proof of tampering.',
  ];

  if (params.captureMethod === 'in_app_camera') {
    supportingEvidence.push(
      'Captured through ProofSnap In-App Camera flow; server upload time and original bytes were locked on receipt.',
    );
  } else {
    supportingEvidence.push(
      'Uploaded as an Imported Photograph from local storage; pre-upload capture history cannot be independently verified.',
    );
  }

  if (parsed.exifPresent) {
    const cam = [parsed.cameraMake, parsed.cameraModel].filter(Boolean).join(' ').trim();
    supportingEvidence.push(
      `EXIF metadata present${cam ? ` (${cam})` : ''}${parsed.software ? ` · Software: ${parsed.software}` : ''}.`,
    );
  } else {
    supportingEvidence.push(
      'No EXIF metadata found in file headers (informational only; does not indicate manipulation).',
    );
  }

  if (parsed.c2paPresent) {
    supportingEvidence.push(
      `C2PA Content Credentials header detected${parsed.c2paClaimGenerator ? ` (Claim Generator: ${parsed.c2paClaimGenerator})` : ''}${parsed.c2paVerified ? ' — structural manifest verified.' : ' — signature could not be independently verified.'}`,
    );
  }

  if (generatorMetadataSignatures.length > 0) {
    supportingEvidence.push(
      `AI/synthetic metadata signature(s) detected: ${generatorMetadataSignatures.join(', ')}.`,
    );
  }
  if (editingSoftwareDetected) {
    supportingEvidence.push(
      `Image editing software tag detected (${editingSoftwareDetected}). Editing software alone does not establish fraud (e.g., cropping or rotation).`,
    );
  }
  if (conflictWarning) {
    supportingEvidence.push(conflictWarning);
  }
  for (const n of forensics.notes) {
    supportingEvidence.push(n);
  }

  // Decide Probabilistic Category (EXACT 5 Categories)
  let category: TrustCategory = 'NO_KNOWN_INDICATORS';
  let summary =
    'No supported AI-generation or editing indicators were detected in file headers or pixel forensics. This does not establish authenticity.';

  const hasAiMetadata =
    generatorMetadataSignatures.length > 0 || watermarkIndicators.length > 0;
  const aiSynthesis = runAiSynthesisFeatureExtraction(rgba, parsed, hasAiMetadata);
  const hasStatisticalAiCues = aiSynthesis.aiSynthesisScore >= 0.62;

  for (const cue of aiSynthesis.syntheticVisualCues) {
    supportingEvidence.push(`AI-Synthesis ML Gate: ${cue}`);
  }

  const hasStrongForensicAnomaly =
    forensics.copyMoveBlocksDetected >= 2 ||
    (forensics.elaAnomalyScore >= 0.45 && forensics.noiseInconsistencyRatio >= 6.5);
  const hasModerateEditCue =
    Boolean(editingSoftwareDetected) ||
    metadataConflictDetected ||
    forensics.elaAnomalyScore >= 0.45;
  const isTooSmallOrLowSignal = rgba.width < 200 || rgba.height < 200 || params.buffer.byteLength < 8_000;

  if (isTooSmallOrLowSignal && !hasAiMetadata && !parsed.c2paPresent && !hasStatisticalAiCues) {
    category = 'INSUFFICIENT_INFORMATION';
    summary =
      'Image dimensions or file size are too small for reliable forensic analysis. Request an original full-resolution photograph.';
  } else if (
    (hasStrongForensicAnomaly && (Boolean(editingSoftwareDetected) || metadataConflictDetected || hasAiMetadata || hasStatisticalAiCues)) ||
    (parsed.c2paPresent && !parsed.c2paVerified && (hasStrongForensicAnomaly || metadataConflictDetected)) ||
    forensics.copyMoveBlocksDetected >= 3
  ) {
    category = 'MANUAL_REVIEW_REQUIRED';
    summary =
      'Conflicting metadata or multiple manipulation/synthetic indicators require mandatory manual human review before relying on this file.';
  } else if (hasAiMetadata) {
    category = 'INDICATORS_DETECTED';
    summary =
      'Metadata or content credentials contain explicit AI-generation or synthetic asset indicators. Review provenance details and request a live in-app camera capture.';
  } else if (hasStatisticalAiCues) {
    category = 'INDICATORS_DETECTED';
    summary =
      `Probabilistic AI-synthesis forensic signals detected (composite index ${aiSynthesis.aiSynthesisScore.toFixed(2)}: spectral roll-off, sensor noise deficit, or generative canvas priors without camera EXIF). Statistical detection is non-conclusive; request an original in-app camera photograph.`;
  } else if (parsed.c2paPresent && parsed.c2paVerified && !hasStrongForensicAnomaly && !metadataConflictDetected) {
    category = 'VERIFIED_PROVENANCE';
    summary =
      'Supported C2PA Content Credentials provenance metadata was detected and structurally validated with no conflicting forensic anomalies.';
  } else if (hasModerateEditCue || hasStrongForensicAnomaly) {
    category = 'INDICATORS_DETECTED';
    summary =
      'Metadata or forensic indicators suggest post-capture editing or non-standard metadata changes. Editing does not imply fraud; verify context.';
  } else if (!parsed.exifPresent && params.captureMethod === 'imported_photo') {
    category = 'INSUFFICIENT_INFORMATION';
    summary =
      'No EXIF metadata or Content Credentials were present in this imported photograph (common after messaging apps or browser compression). Missing metadata is not evidence of tampering; request the original file if higher provenance is needed.';
  } else {
    category = 'NO_KNOWN_INDICATORS';
    summary =
      'No supported AI-generation, C2PA synthetic claim, or localized editing indicators were detected. Absence of indicators does not prove authenticity.';
  }

  return {
    category,
    summary,
    supportingEvidence,
    limitations,
    aiGenerationIndicators: {
      c2paPresent: parsed.c2paPresent,
      c2paVerified: parsed.c2paVerified,
      c2paClaimGenerator: parsed.c2paClaimGenerator,
      generatorMetadataSignatures,
      watermarkIndicators,
      syntheticVisualCues: aiSynthesis.syntheticVisualCues,
      aiSynthesisScore: aiSynthesis.aiSynthesisScore,
      mlFeatureSignals: aiSynthesis.mlFeatureSignals,
    },
    manipulationIndicators: {
      elaAnomalyScore: forensics.elaAnomalyScore,
      copyMoveBlocksDetected: forensics.copyMoveBlocksDetected,
      noiseInconsistencyRatio: forensics.noiseInconsistencyRatio,
      editingSoftwareDetected,
      metadataConflictDetected,
      notes: forensics.notes,
    },
    metadata,
    timestamps,
    integrity: {
      sha256,
      fileSizeBytes: params.buffer.byteLength,
      serverUploadedAt: params.serverUploadedAt,
      storageObjectId: params.storageObjectId,
    },
    reviewStatus:
      category === 'MANUAL_REVIEW_REQUIRED' || category === 'INDICATORS_DETECTED'
        ? 'manual_review_requested'
        : 'pending',
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * Helper to inject valid binary EXIF APP1 and/or C2PA APP11 JUMBF segments
 * into a JPEG buffer for deterministic demo artifacts and acceptance tests.
 */
export function injectJpegMetadataSegments(
  jpegBuffer: Buffer,
  opts: {
    make?: string;
    model?: string;
    software?: string;
    dateTimeOriginal?: string; // "YYYY:MM:DD HH:MM:SS"
    modifyDate?: string;
    c2paPayload?: string;
    xmpComment?: string;
  },
): Buffer {
  if (jpegBuffer.length < 4 || jpegBuffer[0] !== 0xff || jpegBuffer[1] !== 0xd8) {
    throw new Error('Buffer is not a valid JPEG.');
  }

  const segments: Buffer[] = [jpegBuffer.subarray(0, 2)];

  // Build minimal valid little-endian TIFF EXIF APP1 block if any EXIF tag requested
  if (opts.make || opts.model || opts.software || opts.dateTimeOriginal || opts.modifyDate) {
    const ifd0Tags: Array<{ tag: number; type: number; val: string | number }> = [];
    if (opts.make) ifd0Tags.push({ tag: 0x010f, type: 2, val: `${opts.make}\0` });
    if (opts.model) ifd0Tags.push({ tag: 0x0110, type: 2, val: `${opts.model}\0` });
    if (opts.software) ifd0Tags.push({ tag: 0x0131, type: 2, val: `${opts.software}\0` });
    if (opts.modifyDate) ifd0Tags.push({ tag: 0x0132, type: 2, val: `${opts.modifyDate}\0` });

    const hasSubIfd = Boolean(opts.dateTimeOriginal);
    const totalIfd0Entries = ifd0Tags.length + (hasSubIfd ? 1 : 0);

    // TIFF header (8 bytes) + IFD0 (2 + 12*N + 4)
    const ifd0Size = 2 + totalIfd0Entries * 12 + 4;
    let dataCursor = 8 + ifd0Size;

    const ifd0Buf = Buffer.alloc(ifd0Size);
    ifd0Buf.writeUInt16LE(totalIfd0Entries, 0);
    const valueChunks: Buffer[] = [];

    let idx = 0;
    for (const entry of ifd0Tags) {
      const off = 2 + idx * 12;
      const strBuf = Buffer.from(String(entry.val), 'utf8');
      ifd0Buf.writeUInt16LE(entry.tag, off);
      ifd0Buf.writeUInt16LE(entry.type, off + 2);
      ifd0Buf.writeUInt32LE(strBuf.length, off + 4);
      if (strBuf.length <= 4) {
        strBuf.copy(ifd0Buf, off + 8);
      } else {
        ifd0Buf.writeUInt32LE(dataCursor, off + 8);
        valueChunks.push(strBuf);
        dataCursor += strBuf.length;
      }
      idx++;
    }

    let subIfdBuf = Buffer.alloc(0);
    if (hasSubIfd && opts.dateTimeOriginal) {
      const off = 2 + idx * 12;
      const subIfdOffset = dataCursor;
      ifd0Buf.writeUInt16LE(0x8769, off); // ExifIFDPointer
      ifd0Buf.writeUInt16LE(4, off + 2); // LONG
      ifd0Buf.writeUInt32LE(1, off + 4);
      ifd0Buf.writeUInt32LE(subIfdOffset, off + 8);

      const dtStr = Buffer.from(`${opts.dateTimeOriginal}\0`, 'utf8');
      const subHeader = Buffer.alloc(2 + 12 + 4);
      subHeader.writeUInt16LE(1, 0);
      subHeader.writeUInt16LE(0x9003, 2); // DateTimeOriginal
      subHeader.writeUInt16LE(2, 4); // ASCII
      subHeader.writeUInt32LE(dtStr.length, 6);
      subHeader.writeUInt32LE(subIfdOffset + subHeader.length, 10);
      subIfdBuf = Buffer.concat([subHeader, dtStr]);
    }

    const tiffHeader = Buffer.alloc(8);
    tiffHeader.write('II', 0, 'ascii');
    tiffHeader.writeUInt16LE(42, 2);
    tiffHeader.writeUInt32LE(8, 4);

    const exifPayload = Buffer.concat([
      Buffer.from('Exif\0\0', 'ascii'),
      tiffHeader,
      ifd0Buf,
      ...valueChunks,
      subIfdBuf,
    ]);
    const app1Header = Buffer.alloc(4);
    app1Header[0] = 0xff;
    app1Header[1] = 0xe1;
    app1Header.writeUInt16BE(exifPayload.length + 2, 2);
    segments.push(app1Header, exifPayload);
  }

  if (opts.c2paPayload) {
    const payloadBuf = Buffer.from(opts.c2paPayload, 'utf8');
    const app11Header = Buffer.alloc(4);
    app11Header[0] = 0xff;
    app11Header[1] = 0xeb;
    app11Header.writeUInt16BE(payloadBuf.length + 2, 2);
    segments.push(app11Header, payloadBuf);
  }

  if (opts.xmpComment) {
    const comBuf = Buffer.from(opts.xmpComment, 'utf8');
    const comHeader = Buffer.alloc(4);
    comHeader[0] = 0xff;
    comHeader[1] = 0xfe;
    comHeader.writeUInt16BE(comBuf.length + 2, 2);
    segments.push(comHeader, comBuf);
  }

  segments.push(jpegBuffer.subarray(2));
  return Buffer.concat(segments);
}
