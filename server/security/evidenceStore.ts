import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import os from 'node:os';

function resolveWritableRoot(preferredName: string): string {
  const preferred = path.resolve(process.cwd(), preferredName);
  try {
    fs.mkdirSync(preferred, { recursive: true });
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), 'proofsnap', preferredName);
    fs.mkdirSync(fallback, { recursive: true });
    return fallback;
  }
}

const DATA_ROOT = resolveWritableRoot('data');
const EVIDENCE_DIR = path.join(DATA_ROOT, 'evidence');
const HEATMAPS_DIR = path.join(DATA_ROOT, 'heatmaps');
const REPORTS_DIR = path.join(DATA_ROOT, 'reports');
const DEMO_DATA_ROOT = resolveWritableRoot('demo_data');
const DEMO_IMAGES_DIR = path.join(DEMO_DATA_ROOT, 'images');
const DEMO_REPORTS_DIR = path.join(DEMO_DATA_ROOT, 'reports');

const DEMO_ASSET_SEARCH_DIRS = [
  path.resolve(process.cwd(), 'public', 'assets', 'images'),
  path.resolve(process.cwd(), 'dist', 'assets', 'images'),
  path.resolve(process.cwd(), 'src', 'assets', 'images'),
];

export function getDemoDataRoot(): string {
  return DEMO_DATA_ROOT;
}

// Ephemeral in-memory fallback signing key when EVIDENCE_SIGNING_SECRET is not set
const SIGNING_SECRET =
  process.env.EVIDENCE_SIGNING_SECRET && process.env.EVIDENCE_SIGNING_SECRET.length >= 16
    ? process.env.EVIDENCE_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

export function ensureStorageDirectories(): void {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.mkdirSync(HEATMAPS_DIR, { recursive: true });
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.mkdirSync(DEMO_IMAGES_DIR, { recursive: true });
  fs.mkdirSync(DEMO_REPORTS_DIR, { recursive: true });
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function sanitizeSegment(value: string): string {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(value)) {
    throw new Error('Invalid identifier segment.');
  }
  return value;
}

export function resolveConfinedPath(baseDir: string, relativePath: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relativePath);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Path traversal attempt blocked.');
  }
  return resolvedTarget;
}

export type StorageKind = 'evidence' | 'heatmap' | 'report' | 'demo_image' | 'demo_report';

function getBaseDir(kind: StorageKind): string {
  if (kind === 'evidence') return EVIDENCE_DIR;
  if (kind === 'heatmap') return HEATMAPS_DIR;
  if (kind === 'demo_image') return DEMO_IMAGES_DIR;
  if (kind === 'demo_report') return DEMO_REPORTS_DIR;
  return REPORTS_DIR;
}

/**
 * Writes an immutable file using exclusive-create (`wx`) so original evidence
 * can never be silently overwritten.
 */
export function saveImmutableFile(
  kind: StorageKind,
  storageKey: string,
  buffer: Buffer,
): { absolutePath: string; sha256: string; sizeBytes: number } {
  ensureStorageDirectories();
  const baseDir = getBaseDir(kind);
  const targetPath = resolveConfinedPath(baseDir, storageKey);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });

  if (!fs.existsSync(targetPath)) {
    fs.writeFileSync(targetPath, buffer, { flag: 'wx' });
  }
  return {
    absolutePath: targetPath,
    sha256: computeSha256(buffer),
    sizeBytes: buffer.byteLength,
  };
}

export function readStoredFile(kind: StorageKind, storageKey: string): Buffer {
  const baseDir = getBaseDir(kind);
  const targetPath = resolveConfinedPath(baseDir, storageKey);
  return fs.readFileSync(targetPath);
}

export function storedFileExists(kind: StorageKind, storageKey: string): boolean {
  try {
    const baseDir = getBaseDir(kind);
    const targetPath = resolveConfinedPath(baseDir, storageKey);
    return fs.existsSync(targetPath);
  } catch {
    return false;
  }
}

export function readDemoAssetFile(filename: string): Buffer {
  if (!/^[a-zA-Z0-9_.-]+\.(jpg|jpeg|png)$/.test(filename)) {
    throw new Error('Invalid demo asset filename.');
  }
  for (const dir of DEMO_ASSET_SEARCH_DIRS) {
    try {
      const targetPath = resolveConfinedPath(dir, filename);
      if (fs.existsSync(targetPath)) {
        return fs.readFileSync(targetPath);
      }
    } catch {
      // try next search directory
    }
  }
  throw new Error(`Demo asset file not found: ${filename}`);
}

export function createSignedFileUrl(
  kind: StorageKind,
  storageKey: string,
  ttlSeconds = 3600 * 24,
): { url: string; expiresAt: string } {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${kind}:${storageKey}:${exp}`;
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('hex');
  const encodedKey = encodeURIComponent(storageKey);
  return {
    url: `/api/files/${kind}?key=${encodedKey}&exp=${exp}&sig=${sig}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifySignedFileRequest(
  kind: StorageKind,
  storageKey: string,
  expRaw: string,
  sigRaw: string,
): boolean {
  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  if (!/^[a-f0-9]{64}$/.test(sigRaw)) {
    return false;
  }
  const payload = `${kind}:${storageKey}:${exp}`;
  const expected = crypto.createHmac('sha256', SIGNING_SECRET).update(payload).digest('hex');
  const a = Buffer.from(sigRaw, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
