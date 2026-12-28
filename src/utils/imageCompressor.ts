export const DEFAULT_IMAGE_MAX_WIDTH = 1600;
export const DEFAULT_IMAGE_MAX_HEIGHT = 1600;
export const TARGET_34_WIDTH = 1200;
export const TARGET_34_HEIGHT = 1600;
export const DEFAULT_IMAGE_QUALITY = 0.82;
export const SMALL_WEBP_SKIP_BYTES = 180 * 1024; // 180 KB
export const SUPABASE_IMAGE_CACHE_CONTROL_SECONDS = '31536000'; // 1 year
export const IMMUTABLE_MEDIA_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export type ImageFrameMode = 'cover' | 'blur-fit' | 'white-fit';
export type ImageFocalX = 'left' | 'center' | 'right';
export type ImageFocalY = 'top' | 'center' | 'bottom';

export interface CompressImageOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  /** When provided (or 'auto'), renders image onto a standardized 3:4 canvas (1200x1600 default). */
  frameMode?: ImageFrameMode | 'auto';
  focalX?: ImageFocalX;
  focalY?: ImageFocalY;
  /** Optional intake file category tag (e.g., 'floor_plan') used by 'auto' frame detection. */
  tag?: string | null;
  /** Re-render even if input is already a small WebP (used when toggling framing controls). */
  forceFrame?: boolean;
}

export interface CompressImageResult {
  file: File;
  compressed: boolean;
  originalBytes: number;
  compressedBytes: number;
  savedLabel: string | null;
  frameMode?: ImageFrameMode;
  naturalWidth?: number;
  naturalHeight?: number;
}

/**
 * Recommends the cleanest 3:4 framing mode based on natural aspect ratio and optional file tag.
 * - floor_plan -> 'white-fit' (preserves walls & dimensions with 4% white padding)
 * - very tall (ratio < 0.62, e.g., 9:16) or very wide (ratio > 1.55, e.g., 16:9) -> 'blur-fit'
 * - everything else -> 'cover'
 */
export function detectRecommended34FrameMode(
  width: number,
  height: number,
  tag?: string | null
): ImageFrameMode {
  if (String(tag || '').toLowerCase().trim() === 'floor_plan') {
    return 'white-fit';
  }
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return 'cover';
  }
  const ratio = width / height;
  if (ratio < 0.62 || ratio > 1.55) {
    return 'blur-fit';
  }
  return 'cover';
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

function drawFramedImageOnCanvas(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
  frameMode: ImageFrameMode,
  focalX: ImageFocalX,
  focalY: ImageFocalY
): void {
  const imgW = Math.max(1, img.width);
  const imgH = Math.max(1, img.height);

  if (frameMode === 'white-fit') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    const padX = targetW * 0.04;
    const padY = targetH * 0.04;
    const availW = Math.max(1, targetW - padX * 2);
    const availH = Math.max(1, targetH - padY * 2);
    const scale = Math.min(availW / imgW, availH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    ctx.drawImage(img, (targetW - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);
    return;
  }

  if (frameMode === 'blur-fit') {
    // Ambient blurred scaled-cover background (expanded so blur edges never fade out)
    const coverScale = Math.max(targetW / imgW, targetH / imgH);
    const bgPad = 48;
    const bgW = imgW * coverScale + bgPad * 2;
    const bgH = imgH * coverScale + bgPad * 2;
    const bgX = (targetW - bgW) / 2;
    const bgY = (targetH - bgH) / 2;

    ctx.save();
    try {
      ctx.filter = 'blur(24px)';
    } catch {
      // Older browsers may ignore ctx.filter
    }
    ctx.drawImage(img, bgX, bgY, bgW, bgH);
    ctx.restore();

    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, 0, targetW, targetH);

    // Full uncropped image centered on top with subtle shadow
    const fitScale = Math.min(targetW / imgW, targetH / imgH);
    const drawW = imgW * fitScale;
    const drawH = imgH * fitScale;
    const dx = (targetW - drawW) / 2;
    const dy = (targetH - drawH) / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.38)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 8;
    ctx.drawImage(img, dx, dy, drawW, drawH);
    ctx.restore();
    return;
  }

  // 'cover' mode (smart crop with configurable focalX / focalY)
  const scale = Math.max(targetW / imgW, targetH / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const offsetX =
    focalX === 'left' ? 0 : focalX === 'right' ? targetW - drawW : (targetW - drawW) / 2;
  const offsetY =
    focalY === 'top' ? 0 : focalY === 'bottom' ? targetH - drawH : (targetH - drawH) / 2;
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

interface InternalCompressOutput {
  file: File;
  frameMode?: ImageFrameMode;
  naturalWidth?: number;
  naturalHeight?: number;
}

async function compressImageFileInternal(
  file: File,
  options: CompressImageOptions = {}
): Promise<InternalCompressOutput> {
  const isImage =
    String(file.type || '').toLowerCase().startsWith('image/') &&
    String(file.type || '').toLowerCase() !== 'application/pdf' &&
    !String(file.name || '').toLowerCase().endsWith('.pdf');

  if (!isImage) {
    return { file };
  }
  const wantsFraming = Boolean(options.frameMode);
  if (!wantsFraming && !options.forceFrame && !shouldCompressImageFile(file)) {
    return { file };
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    return { file };
  }

  const maxWidth = options.maxWidth ?? (wantsFraming ? TARGET_34_WIDTH : DEFAULT_IMAGE_MAX_WIDTH);
  const maxHeight = options.maxHeight ?? (wantsFraming ? TARGET_34_HEIGHT : DEFAULT_IMAGE_MAX_HEIGHT);
  const quality = options.quality ?? DEFAULT_IMAGE_QUALITY;
  const focalX: ImageFocalX = options.focalX ?? 'center';
  const focalY: ImageFocalY = options.focalY ?? 'center';

  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image for compression.'));
      el.src = objectUrl;
    });

    const resolvedFrameMode: ImageFrameMode | undefined = wantsFraming
      ? options.frameMode === 'auto'
        ? detectRecommended34FrameMode(img.width, img.height, options.tag)
        : options.frameMode
      : undefined;

    const canvas = document.createElement('canvas');
    if (resolvedFrameMode) {
      canvas.width = maxWidth;
      canvas.height = maxHeight;
    } else {
      const target = computeTargetDimensions(img.width, img.height, maxWidth, maxHeight);
      canvas.width = target.width;
      canvas.height = target.height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, frameMode: resolvedFrameMode, naturalWidth: img.width, naturalHeight: img.height };
    }

    if (resolvedFrameMode) {
      drawFramedImageOnCanvas(ctx, img, canvas.width, canvas.height, resolvedFrameMode, focalX, focalY);
    } else {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }

    const blob = await new Promise<Blob | null>((resolve) => {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((b) => resolve(b), 'image/webp', quality);
      } else {
        resolve(null);
      }
    });

    if (!blob || blob.type !== 'image/webp' || blob.size === 0) {
      return { file, frameMode: resolvedFrameMode, naturalWidth: img.width, naturalHeight: img.height };
    }
    if (!resolvedFrameMode && file.size > 0 && blob.size >= file.size) {
      return { file, naturalWidth: img.width, naturalHeight: img.height };
    }

    return {
      file: new File([blob], toWebpFileName(file.name), {
        type: 'image/webp',
        lastModified: Date.now(),
      }),
      frameMode: resolvedFrameMode,
      naturalWidth: img.width,
      naturalHeight: img.height,
    };
  } catch {
    return { file };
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

/**
 * Compresses an image File client-side into lightweight WebP using HTML5 <canvas>.
 * - Skips non-image files (e.g., PDFs) and already small (< 180 KB) WebP files unless framing is requested.
 * - Supports 3:4 aspect ratio framing via `frameMode` ('auto' | 'cover' | 'blur-fit' | 'white-fit').
 * - Falls back cleanly to the original File when canvas WebP is unavailable or larger.
 */
export async function compressImageFileToWebp(
  file: File,
  options: CompressImageOptions = {}
): Promise<File> {
  const result = await compressImageFileInternal(file, options);
  return result.file;
}

export async function compressImageFileWithStats(
  file: File,
  options: CompressImageOptions = {}
): Promise<CompressImageResult> {
  const originalBytes = file.size;
  const result = await compressImageFileInternal(file, options);
  const output = result.file;
  const compressedBytes = output.size;
  const didCompress = output !== file && compressedBytes < originalBytes;
  const didFrame = Boolean(result.frameMode && output !== file);
  const savedLabel = didCompress
    ? `Compressed ${formatBytesHuman(originalBytes)} → ${formatBytesHuman(compressedBytes)}`
    : didFrame
      ? `3:4 ${result.frameMode === 'blur-fit' ? 'Blur Fit' : result.frameMode === 'white-fit' ? 'Floor Plan Fit' : 'Fill'} · ${formatBytesHuman(compressedBytes)}`
      : null;

  return {
    file: output,
    compressed: didCompress || didFrame,
    originalBytes,
    compressedBytes,
    savedLabel,
    frameMode: result.frameMode,
    naturalWidth: result.naturalWidth,
    naturalHeight: result.naturalHeight,
  };
}
