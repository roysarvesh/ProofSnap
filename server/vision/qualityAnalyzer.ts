import { computeDHash, hammingDistanceHex, resizeRGBA, toGrayscaleLuma, type RGBAImage } from './imageCodec';

export interface CaptureQualityResult {
  qualityStatus: 'pass' | 'warn' | 'retake_required';
  qualityScore: number;
  blurVariance: number;
  brightnessMean: number;
  contrastStdDev: number;
  dHash: string;
  isDuplicate: boolean;
  issues: string[];
  qualityNotes: string;
}

/**
 * Deterministic Capture Quality Analyzer (Agent 2 core CV logic).
 * Evaluates sharpness via 3x3 discrete Laplacian variance, exposure/clipping,
 * dynamic contrast, minimum resolution, and duplicate detection without spending LLM tokens.
 */
export function analyzeCaptureQuality(
  image: RGBAImage,
  sha256: string,
  existingSha256s: string[] = [],
  existingDHashes: string[] = [],
): CaptureQualityResult {
  // Normalize working copy to ~320px width for scale-invariant blur measurement
  const targetW = Math.min(320, image.width);
  const targetH = Math.max(32, Math.round((image.height / image.width) * targetW));
  const working = resizeRGBA(image, targetW, targetH);
  const gray = toGrayscaleLuma(working);

  // 1. Exposure & Contrast statistics
  let sum = 0;
  let darkClip = 0;
  let brightClip = 0;
  for (let i = 0; i < gray.length; i++) {
    const v = gray[i];
    sum += v;
    if (v < 18) darkClip++;
    if (v > 242) brightClip++;
  }
  const brightnessMean = sum / gray.length;
  let sqDiff = 0;
  for (let i = 0; i < gray.length; i++) {
    const d = gray[i] - brightnessMean;
    sqDiff += d * d;
  }
  const contrastStdDev = Math.sqrt(sqDiff / gray.length);
  const darkClipRatio = darkClip / gray.length;
  const brightClipRatio = brightClip / gray.length;

  // 2. Sharpness via discrete 3x3 Laplacian variance: [0, 1, 0; 1, -4, 1; 0, 1, 0]
  const lapValues: number[] = [];
  let lapSum = 0;
  for (let y = 1; y < targetH - 1; y++) {
    for (let x = 1; x < targetW - 1; x++) {
      const idx = y * targetW + x;
      const lap =
        gray[idx - targetW] +
        gray[idx + targetW] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      lapValues.push(lap);
      lapSum += lap;
    }
  }
  const lapMean = lapValues.length > 0 ? lapSum / lapValues.length : 0;
  let lapVarSum = 0;
  for (let i = 0; i < lapValues.length; i++) {
    const d = lapValues[i] - lapMean;
    lapVarSum += d * d;
  }
  const blurVariance = lapValues.length > 0 ? lapVarSum / lapValues.length : 0;

  // 3. Perceptual dHash & Duplicate detection
  const dHash = computeDHash(image);
  const exactDuplicate = existingSha256s.includes(sha256);
  const nearDuplicate = existingDHashes.some((h) => hammingDistanceHex(h, dHash) <= 5);
  const isDuplicate = exactDuplicate || nearDuplicate;

  // 4. Score & Diagnostics
  let score = 100;
  const issues: string[] = [];

  if (image.width < 480 || image.height < 360) {
    score -= 30;
    issues.push(`Low resolution (${image.width}x${image.height}); capture at least 640x480 for surface detail.`);
  }

  if (blurVariance < 35) {
    score -= 45;
    issues.push('Severe motion or focus blur detected; hold steady and retake photograph.');
  } else if (blurVariance < 85) {
    score -= 18;
    issues.push('Mild softness detected; ensure surface details are sharply focused.');
  }

  if (brightnessMean < 42 || darkClipRatio > 0.35) {
    score -= 35;
    issues.push('Underexposed / too dark; turn on room lights or open blinds and retake.');
  } else if (brightnessMean > 222 || brightClipRatio > 0.35) {
    score -= 30;
    issues.push('Overexposed highlights; avoid pointing directly into strong window glare.');
  }

  if (contrastStdDev < 18) {
    score -= 22;
    issues.push('Very low tonal contrast; surface features may be obscured.');
  }

  if (isDuplicate) {
    score -= 20;
    issues.push(
      exactDuplicate
        ? 'Exact duplicate photograph detected (matching SHA-256 hash).'
        : 'Near-duplicate photograph detected (matching perceptual hash).',
    );
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
  let qualityStatus: 'pass' | 'warn' | 'retake_required' = 'pass';
  if (clampedScore < 55 || blurVariance < 35 || brightnessMean < 40) {
    qualityStatus = 'retake_required';
  } else if (clampedScore < 80 || isDuplicate) {
    qualityStatus = 'warn';
  }

  const qualityNotes =
    issues.length === 0
      ? `Sharp focus (Laplacian ${blurVariance.toFixed(0)}) and balanced exposure (mean luma ${brightnessMean.toFixed(0)}/255).`
      : issues.join(' ');

  return {
    qualityStatus,
    qualityScore: clampedScore,
    blurVariance: Number(blurVariance.toFixed(2)),
    brightnessMean: Number(brightnessMean.toFixed(1)),
    contrastStdDev: Number(contrastStdDev.toFixed(1)),
    dHash,
    isDuplicate,
    issues,
    qualityNotes,
  };
}
