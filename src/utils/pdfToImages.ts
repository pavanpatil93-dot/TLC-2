import * as pdfjsLib from 'pdfjs-dist';

let workerConfigured = false;

function ensurePdfWorker(): void {
  if (workerConfigured) return;
  workerConfigured = true;
  if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url
      ).toString();
    } catch {
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/readers/pdf.worker.min.mjs';
    }
  }
}

export interface PdfPageThumbnail {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
}

export interface ConvertPdfPagesOptions {
  scale?: number;
  format?: 'image/webp' | 'image/jpeg';
  quality?: number;
  fileName?: string;
}

export function buildPdfPageFileName(
  pdfName: string,
  pageNumber: number,
  format: 'image/webp' | 'image/jpeg' = 'image/webp'
): string {
  const ext = format === 'image/jpeg' ? 'jpg' : 'webp';
  const base = String(pdfName || 'brochure')
    .replace(/\.pdf$/i, '')
    .trim()
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/^-+|-+$/g, '') || 'brochure';
  return `${base}-page-${pageNumber}.${ext}`;
}

function releaseCanvas(canvas: HTMLCanvasElement): void {
  try {
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Renders fast low-resolution thumbnails (scale 0.4) for the client-side PDF page picker.
 * Runs strictly in the browser — never executes canvas rendering on Node.js servers.
 */
export async function renderPdfThumbnails(
  file: Blob,
  maxPages = 30
): Promise<PdfPageThumbnail[]> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return [];
  }
  ensurePdfWorker();
  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;
  const limit = Math.min(pdf.numPages, Math.max(1, maxPages));
  const thumbnails: PdfPageThumbnail[] = [];

  try {
    for (let pageNum = 1; pageNum <= limit; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 0.4 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      try {
        if (!ctx) continue;
        await page.render({ canvasContext: ctx, viewport }).promise;
        let dataUrl = canvas.toDataURL('image/webp', 0.72);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        }
        thumbnails.push({
          pageNumber: pageNum,
          dataUrl,
          width: canvas.width,
          height: canvas.height,
        });
      } finally {
        releaseCanvas(canvas);
        page.cleanup();
      }
    }
    return thumbnails;
  } finally {
    await pdf.destroy().catch(() => {});
  }
}

/**
 * Converts selected PDF pages into compressed WebP/JPEG File objects client-side.
 * Releases canvas memory immediately after each page.
 */
export async function convertSelectedPdfPagesToFiles(
  file: File | Blob,
  pageNumbers: readonly number[],
  options: ConvertPdfPagesOptions = {}
): Promise<File[]> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return [];
  }
  const uniquePages = Array.from(
    new Set(pageNumbers.filter((n) => Number.isInteger(n) && n >= 1))
  ).sort((a, b) => a - b);
  if (uniquePages.length === 0) return [];

  ensurePdfWorker();
  const scale = options.scale ?? 1.75;
  const preferredFormat = options.format ?? 'image/webp';
  const quality = options.quality ?? 0.85;
  const pdfName = options.fileName || (file instanceof File ? file.name : 'brochure.pdf');

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;
  const outputs: File[] = [];

  try {
    for (const pageNum of uniquePages) {
      if (pageNum > pdf.numPages) continue;
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      try {
        if (!ctx) continue;
        await page.render({ canvasContext: ctx, viewport }).promise;

        let actualFormat: 'image/webp' | 'image/jpeg' = preferredFormat;
        let blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), preferredFormat, quality)
        );
        if (!blob || blob.type !== preferredFormat || blob.size === 0) {
          actualFormat = 'image/jpeg';
          blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
          );
        }
        if (!blob || blob.size === 0) continue;

        const outName = buildPdfPageFileName(pdfName, pageNum, actualFormat);
        outputs.push(
          new File([blob], outName, {
            type: actualFormat,
            lastModified: Date.now(),
          })
        );
      } finally {
        releaseCanvas(canvas);
        page.cleanup();
      }
    }
    return outputs;
  } finally {
    await pdf.destroy().catch(() => {});
  }
}
