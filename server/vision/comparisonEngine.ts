import { performance } from 'node:perf_hooks';
import type { CvSubAgentTrace, DiffRegion } from '../../src/types/domain';
import { encodePngBuffer, resizeRGBA, toGrayscaleLuma, type RGBAImage } from './imageCodec';

export interface VisionComparisonResult {
  ssimScore: number;
  alignmentStatus: 'aligned' | 'shifted' | 'unalignable';
  alignmentCorrelation: number;
  shiftX: number;
  shiftY: number;
  lightingDelta: number;
  changedAreaPercent: number;
  regions: DiffRegion[];
  heatmapPng: Buffer;
  summaryNote: string;
  cvSubAgents: CvSubAgentTrace[];
}

const ANALYSIS_W = 256;
const ANALYSIS_H = 192;

function computeMeanStd(arr: Float32Array): { mean: number; std: number } {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;
  let sq = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - mean;
    sq += d * d;
  }
  return { mean, std: Math.sqrt(sq / arr.length) || 1 };
}

/**
 * Normalizes `src` luminance distribution to match `ref` mean and standard deviation.
 * Eliminates false positives caused by daylight, exposure, or shadow shifts.
 */
function normalizeLuminanceToReference(src: Float32Array, ref: Float32Array): {
  normalized: Float32Array;
  lightingDelta: number;
} {
  const s = computeMeanStd(src);
  const r = computeMeanStd(ref);
  const out = new Float32Array(src.length);
  const gain = Math.min(2.2, Math.max(0.45, r.std / s.std));
  for (let i = 0; i < src.length; i++) {
    const v = (src[i] - s.mean) * gain + r.mean;
    out[i] = Math.min(255, Math.max(0, v));
  }
  return {
    normalized: out,
    lightingDelta: Number(Math.abs(s.mean - r.mean).toFixed(1)),
  };
}

/**
 * Computes edge magnitude map (Sobel approximation) on a small grid so alignment
 * locks onto architectural geometry (walls, windows, door frames) rather than shadows.
 */
function computeEdgeMap(gray: Float32Array, w: number, h: number): Float32Array {
  const edges = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const gx =
        -gray[idx - w - 1] +
        gray[idx - w + 1] -
        2 * gray[idx - 1] +
        2 * gray[idx + 1] -
        gray[idx + w - 1] +
        gray[idx + w + 1];
      const gy =
        -gray[idx - w - 1] -
        2 * gray[idx - w] -
        gray[idx - w + 1] +
        gray[idx + w - 1] +
        2 * gray[idx + w] +
        gray[idx + w + 1];
      edges[idx] = Math.min(255, Math.sqrt(gx * gx + gy * gy) * 0.25);
    }
  }
  return edges;
}

/**
 * Multi-offset translation registration maximizing Normalized Cross-Correlation (NCC)
 * across both luminance and architectural edge structure.
 */
function estimateTranslationAlignment(
  baseImg: RGBAImage,
  currImg: RGBAImage,
): { shiftX: number; shiftY: number; correlation: number } {
  const sw = 64;
  const sh = 48;
  const bSmall = toGrayscaleLuma(resizeRGBA(baseImg, sw, sh));
  const cSmall = toGrayscaleLuma(resizeRGBA(currImg, sw, sh));
  const bEdge = computeEdgeMap(bSmall, sw, sh);
  const cEdge = computeEdgeMap(cSmall, sw, sh);

  let bestCorr = -1;
  let bestDx = 0;
  let bestDy = 0;

  const maxDx = 8;
  const maxDy = 6;

  for (let dy = -maxDy; dy <= maxDy; dy++) {
    for (let dx = -maxDx; dx <= maxDx; dx++) {
      let sumB = 0;
      let sumC = 0;
      let count = 0;
      for (let y = maxDy; y < sh - maxDy; y++) {
        for (let x = maxDx; x < sw - maxDx; x++) {
          const bi = y * sw + x;
          const ci = (y + dy) * sw + (x + dx);
          sumB += bSmall[bi] * 0.65 + bEdge[bi] * 0.35;
          sumC += cSmall[ci] * 0.65 + cEdge[ci] * 0.35;
          count++;
        }
      }
      const meanB = sumB / count;
      const meanC = sumC / count;
      let num = 0;
      let denB = 0;
      let denC = 0;
      for (let y = maxDy; y < sh - maxDy; y++) {
        for (let x = maxDx; x < sw - maxDx; x++) {
          const bi = y * sw + x;
          const ci = (y + dy) * sw + (x + dx);
          const vb = bSmall[bi] * 0.65 + bEdge[bi] * 0.35 - meanB;
          const vc = cSmall[ci] * 0.65 + cEdge[ci] * 0.35 - meanC;
          num += vb * vc;
          denB += vb * vb;
          denC += vc * vc;
        }
      }
      const denom = Math.sqrt(denB * denC);
      const corr = denom > 1e-6 ? num / denom : 0;
      if (corr > bestCorr) {
        bestCorr = corr;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  return {
    shiftX: Math.round(bestDx * (ANALYSIS_W / sw)),
    shiftY: Math.round(bestDy * (ANALYSIS_H / sh)),
    correlation: Number(Math.max(0, Math.min(1, bestCorr)).toFixed(3)),
  };
}

/**
 * Full deterministic Computer Vision Comparison Pipeline (Phase 3):
 * 1. Normalizes geometry & luminance to resist lighting/shadow drift.
 * 2. Registers viewpoints via NCC alignment (marking unalignable viewpoints cleanly).
 * 3. Computes windowed Wang et al. Structural Similarity Index (SSIM).
 * 4. Clusters localized structural difference regions into normalized bounding boxes.
 * 5. Renders a PNG difference heatmap overlay for visual inspection & PDF reporting.
 */
export function compareRoomPhotographs(
  baselineImg: RGBAImage,
  currentImg: RGBAImage,
): VisionComparisonResult {
  const tAlign0 = performance.now();
  const baseResized = resizeRGBA(baselineImg, ANALYSIS_W, ANALYSIS_H);
  const currResized = resizeRGBA(currentImg, ANALYSIS_W, ANALYSIS_H);

  const alignment = estimateTranslationAlignment(baseResized, currResized);
  let alignmentStatus: 'aligned' | 'shifted' | 'unalignable' = 'aligned';
  if (alignment.correlation < 0.30) {
    alignmentStatus = 'unalignable';
  } else if (
    alignment.correlation < 0.56 ||
    Math.abs(alignment.shiftX) > 12 ||
    Math.abs(alignment.shiftY) > 10
  ) {
    alignmentStatus = 'shifted';
  }
  const alignMs = Number((performance.now() - tAlign0).toFixed(2));

  const tPhoto0 = performance.now();
  const baseGray = toGrayscaleLuma(baseResized);
  const currGrayRaw = toGrayscaleLuma(currResized);
  const { normalized: currGray, lightingDelta } = normalizeLuminanceToReference(
    currGrayRaw,
    baseGray,
  );
  const photoMs = Number((performance.now() - tPhoto0).toFixed(2));

  // Windowed 8x8 SSIM across aligned overlapping grid
  const tSsim0 = performance.now();
  const blockSize = 8;
  const cols = Math.floor(ANALYSIS_W / blockSize);
  const rows = Math.floor(ANALYSIS_H / blockSize);
  const diffGrid = new Float32Array(cols * rows);

  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  const shiftX = alignmentStatus === 'unalignable' ? 0 : alignment.shiftX;
  const shiftY = alignmentStatus === 'unalignable' ? 0 : alignment.shiftY;

  let ssimAccum = 0;
  let validBlocks = 0;

  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < cols; bx++) {
      let sumB = 0;
      let sumC = 0;
      let n = 0;
      for (let py = 0; py < blockSize; py++) {
        for (let px = 0; px < blockSize; px++) {
          const x = bx * blockSize + px;
          const y = by * blockSize + py;
          const cx = x + shiftX;
          const cy = y + shiftY;
          if (cx >= 0 && cx < ANALYSIS_W && cy >= 0 && cy < ANALYSIS_H) {
            sumB += baseGray[y * ANALYSIS_W + x];
            sumC += currGray[cy * ANALYSIS_W + cx];
            n++;
          }
        }
      }
      if (n < 16) {
        diffGrid[by * cols + bx] = 0;
        continue;
      }
      const muB = sumB / n;
      const muC = sumC / n;
      let varB = 0;
      let varC = 0;
      let cov = 0;
      for (let py = 0; py < blockSize; py++) {
        for (let px = 0; px < blockSize; px++) {
          const x = bx * blockSize + px;
          const y = by * blockSize + py;
          const cx = x + shiftX;
          const cy = y + shiftY;
          if (cx >= 0 && cx < ANALYSIS_W && cy >= 0 && cy < ANALYSIS_H) {
            const db = baseGray[y * ANALYSIS_W + x] - muB;
            const dc = currGray[cy * ANALYSIS_W + cx] - muC;
            varB += db * db;
            varC += dc * dc;
            cov += db * dc;
          }
        }
      }
      varB /= n;
      varC /= n;
      cov /= n;

      const ssim =
        ((2 * muB * muC + C1) * (2 * cov + C2)) /
        ((muB * muB + muC * muC + C1) * (varB + varC + C2));
      const clampedSsim = Math.max(0, Math.min(1, ssim));
      ssimAccum += clampedSsim;
      validBlocks++;
      diffGrid[by * cols + bx] = 1 - clampedSsim;
    }
  }

  const ssimScore = Number((validBlocks > 0 ? ssimAccum / validBlocks : 0).toFixed(3));
  const ssimMs = Number((performance.now() - tSsim0).toFixed(2));

  // Adaptive threshold to ignore minor JPEG noise and soft shadows
  const tCluster0 = performance.now();
  const threshold = alignmentStatus === 'shifted' ? 0.38 : 0.28;
  const activeMask = new Uint8Array(cols * rows);
  let activeCount = 0;
  for (let i = 0; i < diffGrid.length; i++) {
    if (diffGrid[i] >= threshold) {
      activeMask[i] = 1;
      activeCount++;
    }
  }
  const changedAreaPercent = Number(((activeCount / diffGrid.length) * 100).toFixed(1));

  // Connected-component clustering into normalized bounding boxes
  const visited = new Uint8Array(cols * rows);
  const rawRegions: DiffRegion[] = [];

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const start = y * cols + x;
      if (!activeMask[start] || visited[start]) continue;

      const queue: number[] = [start];
      visited[start] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let intensitySum = 0;
      let cells = 0;

      while (queue.length > 0) {
        const cur = queue.shift()!;
        const cx = cur % cols;
        const cy = Math.floor(cur / cols);
        minX = Math.min(minX, cx);
        maxX = Math.max(maxX, cx);
        minY = Math.min(minY, cy);
        maxY = Math.max(maxY, cy);
        intensitySum += diffGrid[cur];
        cells++;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) {
              const ni = ny * cols + nx;
              if (activeMask[ni] && !visited[ni]) {
                visited[ni] = 1;
                queue.push(ni);
              }
            }
          }
        }
      }

      if (cells >= 2) {
        rawRegions.push({
          x: Number((minX / cols).toFixed(3)),
          y: Number((minY / rows).toFixed(3)),
          w: Number(((maxX - minX + 1) / cols).toFixed(3)),
          h: Number(((maxY - minY + 1) / rows).toFixed(3)),
          intensity: Number(Math.min(1, intensitySum / cells).toFixed(3)),
        });
      }
    }
  }

  rawRegions.sort((a, b) => b.w * b.h * b.intensity - a.w * a.h * a.intensity);
  const regions = rawRegions.slice(0, 6);

  // Render translucent difference heatmap overlay PNG onto the current frame
  const heatData = new Uint8Array(currResized.data);
  for (let y = 0; y < ANALYSIS_H; y++) {
    const by = Math.min(rows - 1, Math.floor(y / blockSize));
    for (let x = 0; x < ANALYSIS_W; x++) {
      const bx = Math.min(cols - 1, Math.floor(x / blockSize));
      const d = diffGrid[by * cols + bx];
      if (d > threshold * 0.75) {
        const strength = Math.min(0.72, Math.max(0.15, (d - threshold * 0.75) / (1 - threshold * 0.75)));
        const idx = (y * ANALYSIS_W + x) * 4;
        // Amber (#F59E0B) -> Crimson (#DC2626) heat gradient
        const hr = 225;
        const hg = d > 0.52 ? 42 : 145;
        const hb = 38;
        heatData[idx] = Math.round(heatData[idx] * (1 - strength) + hr * strength);
        heatData[idx + 1] = Math.round(heatData[idx + 1] * (1 - strength) + hg * strength);
        heatData[idx + 2] = Math.round(heatData[idx + 2] * (1 - strength) + hb * strength);
      }
    }
  }

  // Draw crisp box outlines around top detected change regions
  for (const reg of regions) {
    const x0 = Math.max(0, Math.floor(reg.x * ANALYSIS_W));
    const y0 = Math.max(0, Math.floor(reg.y * ANALYSIS_H));
    const x1 = Math.min(ANALYSIS_W - 1, Math.floor((reg.x + reg.w) * ANALYSIS_W));
    const y1 = Math.min(ANALYSIS_H - 1, Math.floor((reg.y + reg.h) * ANALYSIS_H));

    const paint = (px: number, py: number) => {
      const idx = (py * ANALYSIS_W + px) * 4;
      heatData[idx] = 220;
      heatData[idx + 1] = 38;
      heatData[idx + 2] = 38;
      heatData[idx + 3] = 255;
    };
    for (let x = x0; x <= x1; x++) {
      paint(x, y0);
      paint(x, y1);
    }
    for (let y = y0; y <= y1; y++) {
      paint(x0, y);
      paint(x1, y);
    }
  }

  const heatmapPng = encodePngBuffer({
    width: ANALYSIS_W,
    height: ANALYSIS_H,
    data: heatData,
  });

  const clusterMs = Number((performance.now() - tCluster0).toFixed(2));

  const tPolicy0 = performance.now();
  const policyStatus: 'pass' | 'warn' | 'flag' =
    alignmentStatus === 'unalignable'
      ? 'flag'
      : ssimScore < 0.78 && regions.length > 0
        ? 'warn'
        : 'pass';
  const policyDetail =
    alignmentStatus === 'unalignable'
      ? 'Viewpoint correlation below 0.30; gated as UNCERTAIN to prevent false damage attribution.'
      : ssimScore < 0.78 && regions.length > 0
        ? `Localized structural divergence across ${changedAreaPercent}% surface area (${regions.length} clustered ROI); routed for semantic wear-vs-damage review.`
        : 'Surface geometry matches baseline within normal lighting and wear tolerance.';
  const policyMs = Number((performance.now() - tPolicy0).toFixed(2));

  const cvSubAgents: CvSubAgentTrace[] = [
    {
      id: 'geometry_alignment',
      name: 'Geometry & Homography Sub-Agent',
      status:
        alignmentStatus === 'unalignable'
          ? 'flag'
          : alignmentStatus === 'shifted'
            ? 'warn'
            : 'pass',
      durationMs: alignMs,
      metric: `NCC ${alignment.correlation.toFixed(3)} · Δ(${shiftX}, ${shiftY})px`,
      detail: `Edge-weighted normalized cross-correlation locked onto room architecture (${alignmentStatus}).`,
    },
    {
      id: 'photometric_norm',
      name: 'Photometric Illumination Sub-Agent',
      status: lightingDelta > 38 ? 'warn' : 'pass',
      durationMs: photoMs,
      metric: `ΔLuma ${lightingDelta.toFixed(1)}`,
      detail:
        lightingDelta > 38
          ? 'Significant ambient exposure shift compensated via gain-clamped z-score normalization.'
          : 'Daylight/exposure variance normalized cleanly to baseline luminance distribution.',
    },
    {
      id: 'structural_ssim_diff',
      name: 'Windowed SSIM & Edge Diff Sub-Agent',
      status: ssimScore < 0.72 ? 'flag' : ssimScore < 0.86 ? 'warn' : 'pass',
      durationMs: ssimMs,
      metric: `SSIM ${ssimScore.toFixed(3)}`,
      detail: `Evaluated ${validBlocks} aligned 8×8 luminance/contrast/structure windows across the room frame.`,
    },
    {
      id: 'region_clusterer',
      name: 'Damage ROI Clustering Sub-Agent',
      status: regions.length >= 2 ? 'warn' : 'pass',
      durationMs: clusterMs,
      metric: `${regions.length} ROI · ${changedAreaPercent}% area`,
      detail:
        regions.length > 0
          ? `Connected-component clustering localized ${regions.length} bounded change region(s) and rendered PNG heatmap.`
          : 'No contiguous structural difference clusters exceeded adaptive noise threshold.',
    },
    {
      id: 'policy_wear_classifier',
      name: 'Normal-Wear vs Damage Policy Sub-Agent',
      status: policyStatus,
      durationMs: policyMs,
      metric: policyStatus === 'pass' ? 'Within Baseline' : policyStatus === 'warn' ? 'Change Escalated' : 'Uncertain Gate',
      detail: policyDetail,
    },
  ];

  const summaryNote =
    alignmentStatus === 'unalignable'
      ? `Camera viewpoint or room mismatch prevented reliable alignment (NCC ${alignment.correlation}). Manual review required.`
      : `SSIM ${ssimScore.toFixed(3)} (${alignmentStatus}, NCC ${alignment.correlation}, lighting delta ${lightingDelta} luma, ${regions.length} localized region${regions.length === 1 ? '' : 's'}).`;

  return {
    ssimScore,
    alignmentStatus,
    alignmentCorrelation: alignment.correlation,
    shiftX,
    shiftY,
    lightingDelta,
    changedAreaPercent,
    regions,
    heatmapPng,
    summaryNote,
    cvSubAgents,
  };
}
