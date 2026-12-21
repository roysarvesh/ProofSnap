import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8Array; // length = width * height * 4
}

export function decodeImageBuffer(buffer: Buffer, mimeType: string): RGBAImage {
  if (mimeType === 'image/png' || (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47)) {
    const png = PNG.sync.read(buffer);
    return {
      width: png.width,
      height: png.height,
      data: new Uint8Array(png.data),
    };
  }
  if (mimeType === 'image/jpeg' || (buffer[0] === 0xff && buffer[1] === 0xd8)) {
    const decoded = jpeg.decode(buffer, { useTArray: true, formatAsRGBA: true });
    return {
      width: decoded.width,
      height: decoded.height,
      data: decoded.data,
    };
  }
  throw new Error(`Unsupported image encoding (${mimeType}). Upload JPEG or PNG photographs.`);
}

export function encodePngBuffer(image: RGBAImage): Buffer {
  const png = new PNG({ width: image.width, height: image.height });
  png.data = Buffer.from(image.data);
  return PNG.sync.write(png);
}

/**
 * Fast bilinear downsampler/resizer for consistent CV processing.
 */
export function resizeRGBA(src: RGBAImage, targetW: number, targetH: number): RGBAImage {
  const dst = new Uint8Array(targetW * targetH * 4);
  const scaleX = src.width / targetW;
  const scaleY = src.height / targetH;

  for (let y = 0; y < targetH; y++) {
    const sy = Math.min(src.height - 1, Math.max(0, (y + 0.5) * scaleY - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(src.height - 1, y0 + 1);
    const wy = sy - y0;

    for (let x = 0; x < targetW; x++) {
      const sx = Math.min(src.width - 1, Math.max(0, (x + 0.5) * scaleX - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(src.width - 1, x0 + 1);
      const wx = sx - x0;

      const idx00 = (y0 * src.width + x0) * 4;
      const idx10 = (y0 * src.width + x1) * 4;
      const idx01 = (y1 * src.width + x0) * 4;
      const idx11 = (y1 * src.width + x1) * 4;
      const outIdx = (y * targetW + x) * 4;

      for (let c = 0; c < 4; c++) {
        const top = src.data[idx00 + c] * (1 - wx) + src.data[idx10 + c] * wx;
        const bot = src.data[idx01 + c] * (1 - wx) + src.data[idx11 + c] * wx;
        dst[outIdx + c] = Math.round(top * (1 - wy) + bot * wy);
      }
    }
  }
  return { width: targetW, height: targetH, data: dst };
}

/**
 * ITU-R BT.601 luma conversion returning Float32Array in [0, 255].
 */
export function toGrayscaleLuma(img: RGBAImage): Float32Array {
  const luma = new Float32Array(img.width * img.height);
  for (let i = 0, p = 0; i < luma.length; i++, p += 4) {
    luma[i] = 0.299 * img.data[p] + 0.587 * img.data[p + 1] + 0.114 * img.data[p + 2];
  }
  return luma;
}

/**
 * Computes a 64-bit difference perceptual hash (dHash) as 16-char hex string
 * for robust near-duplicate photograph detection.
 */
export function computeDHash(img: RGBAImage): string {
  const small = resizeRGBA(img, 9, 8);
  const gray = toGrayscaleLuma(small);
  let bits = '';
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = gray[y * 9 + x];
      const right = gray[y * 9 + x + 1];
      bits += left > right ? '1' : '0';
    }
  }
  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  }
  return hex;
}

export function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let xor = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (xor > 0) {
      dist += xor & 1;
      xor >>= 1;
    }
  }
  return dist;
}
