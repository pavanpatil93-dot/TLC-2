import * as pdfjsLib from 'pdfjs-dist';

export const BROCHURE_MAX_PAGES = 15;
export const BROCHURE_PAGE_MAX_WIDTH = 1400;
export const BROCHURE_WEBP_QUALITY = 0.8;

let workerConfigured = false;
function ensurePdfWorker() {
  if (workerConfigured) return;
  workerConfigured = true;
  if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = '/readers/pdf.worker.min.mjs';
  }
}

export interface RenderedBrochurePage {
  pageNumber: number;
  dataUrl: string;
}

/**
 * Renders up to 15 pages of a PDF Blob into compressed WebP images (maxWidth 1400, quality 0.8)
 * directly in the browser so Render's free-tier server never hits OOM or CPU timeouts.
 * Falls back gracefully to [] if browser canvas/worker is unavailable.
 */
export async function renderPdfBrochurePagesToWebP(
  pdfBlob: Blob,
  opts: { maxPages?: number; maxWidth?: number; quality?: number } = {}
): Promise<RenderedBrochurePage[]> {
  if (typeof document === 'undefined') return [];
  const maxPages = Math.min(opts.maxPages ?? BROCHURE_MAX_PAGES, BROCHURE_MAX_PAGES);
  const maxWidth = opts.maxWidth ?? BROCHURE_PAGE_MAX_WIDTH;
  const quality = opts.quality ?? BROCHURE_WEBP_QUALITY;

  try {
    ensurePdfWorker();
    const arrayBuffer = await pdfBlob.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const total = Math.min(pdf.numPages, maxPages);
    const out: RenderedBrochurePage[] = [];

    for (let pageNum = 1; pageNum <= total; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale =
        baseViewport.width > 0
          ? Math.min(2, maxWidth / baseViewport.width)
          : 1;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      await page.render({ canvasContext: ctx, viewport }).promise;
      let dataUrl = canvas.toDataURL('image/webp', quality);
      if (!dataUrl.startsWith('data:image/webp')) {
        dataUrl = canvas.toDataURL('image/jpeg', quality);
      }
      out.push({ pageNumber: pageNum, dataUrl });
    }
    return out;
  } catch {
    return [];
  }
}
