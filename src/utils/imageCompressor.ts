export const DEFAULT_IMAGE_MAX_WIDTH = 1600;
export const DEFAULT_IMAGE_MAX_HEIGHT = 1600;
export const DEFAULT_IMAGE_QUALITY = 0.82;
export const SMALL_WEBP_SKIP_BYTES = 180 * 1024; // 180 KB
export const SUPABASE_IMAGE_CACHE_CONTROL_SECONDS = '31536000'; // 1 year
export const IMMUTABLE_MEDIA_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
}

export interface CompressImageResult {
  file: File;
  compressed: boolean;
  originalBytes: number;
  compressedBytes: number;
  savedLabel: string | null;
}

export function formatBytesHuman(bytes: number): string {
  const safe = Math.max(0, Number(bytes) || 0);
  if (safe >= 1024 * 1024) {
    return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (safe >= 1024) {
    return `${Math.round(safe / 1024)} KB`;
  }
  return `${Math.round(safe)} B`;
}

export function shouldCompressImageFile(file: {
  type?: string | null;
  name?: string | null;
  size?: number | null;
}): boolean {
  const mime = String(file.type || '').toLowerCase();
  const name = String(file.name || '').toLowerCase();
  const size = Number(file.size ?? 0);

  if (!mime.startsWith('image/')) {
    return false;
  }
  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return false;
  }
  // Skip already-optimized small WebP assets
  if ((mime === 'image/webp' || name.endsWith('.webp')) && size > 0 && size < SMALL_WEBP_SKIP_BYTES) {
    return false;
  }
  return true;
}

function toWebpFileName(name: string): string {
  const trimmed = String(name || 'photo').trim();
  if (/\.webp$/i.test(trimmed)) return trimmed;
  const replaced = trimmed.replace(/\.(jpe?g|png|bmp|tiff?|gif|heic|heif)$/i, '.webp');
  return replaced.endsWith('.webp') ? replaced : `${replaced}.webp`;
}

function computeTargetDimensions(
  width: number,
  height: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const scaleW = width > maxWidth ? maxWidth / width : 1;
  const scaleH = height > maxHeight ? maxHeight / height : 1;
  const scale = Math.min(scaleW, scaleH, 1);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Compresses an image File client-side into lightweight WebP using HTML5 <canvas>.
 * - Skips non-image files (e.g., PDFs) and already small (< 180 KB) WebP files.
 * - Falls back cleanly to the original File when canvas WebP is unavailable or larger.
 */
export async function compressImageFileToWebp(
  file: File,
  options: CompressImageOptions = {}
): Promise<File> {
  if (!shouldCompressImageFile(file)) {
    return file;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    return file;
  }

  const maxWidth = options.maxWidth ?? DEFAULT_IMAGE_MAX_WIDTH;
  const maxHeight = options.maxHeight ?? DEFAULT_IMAGE_MAX_HEIGHT;
  const quality = options.quality ?? DEFAULT_IMAGE_QUALITY;

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image for compression.'));
      el.src = objectUrl;
    });

    const target = computeTargetDimensions(img.width, img.height, maxWidth, maxHeight);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, target.width, target.height);

    const blob = await new Promise<Blob | null>((resolve) => {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((b) => resolve(b), 'image/webp', quality);
      } else {
        resolve(null);
      }
    });

    if (!blob || blob.type !== 'image/webp' || blob.size === 0) {
      return file;
    }
    if (file.size > 0 && blob.size >= file.size) {
      return file;
    }

    return new File([blob], toWebpFileName(file.name), {
      type: 'image/webp',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

export async function compressImageFileWithStats(
  file: File,
  options: CompressImageOptions = {}
): Promise<CompressImageResult> {
  const originalBytes = file.size;
  const output = await compressImageFileToWebp(file, options);
  const compressedBytes = output.size;
  const didCompress = output !== file && compressedBytes < originalBytes;
  return {
    file: output,
    compressed: didCompress,
    originalBytes,
    compressedBytes,
    savedLabel: didCompress
      ? `Compressed ${formatBytesHuman(originalBytes)} → ${formatBytesHuman(compressedBytes)}`
      : null,
  };
}
