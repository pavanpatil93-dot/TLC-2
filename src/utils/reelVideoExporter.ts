import type { ReelSlide, ReelStoryboard } from './propertyReelBuilder';

export const REEL_WIDTH = 720;
export const REEL_HEIGHT = 1280;
export const REEL_FPS = 30;

export interface ExportReelOptions {
  onProgress?: (pct: number) => void;
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

async function loadImageSafe(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  scale: number,
  panX: number
): void {
  const imgRatio = img.width / Math.max(1, img.height);
  const canvasRatio = REEL_WIDTH / REEL_HEIGHT;
  let drawW = REEL_WIDTH;
  let drawH = REEL_HEIGHT;
  if (imgRatio > canvasRatio) {
    drawH = REEL_HEIGHT;
    drawW = drawH * imgRatio;
  } else {
    drawW = REEL_WIDTH;
    drawH = drawW / imgRatio;
  }
  drawW *= scale;
  drawH *= scale;
  const x = (REEL_WIDTH - drawW) / 2 + panX;
  const y = (REEL_HEIGHT - drawH) / 2;
  ctx.drawImage(img, x, y, drawW, drawH);
}

function drawOutroFrame(ctx: CanvasRenderingContext2D, slide: ReelSlide, progress: number): void {
  const grad = ctx.createLinearGradient(0, 0, REEL_WIDTH, REEL_HEIGHT);
  grad.addColorStop(0, '#0F1115');
  grad.addColorStop(1, '#1A1E26');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

  ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(48, 84, REEL_WIDTH - 96, REEL_HEIGHT - 168);

  const alpha = Math.min(1, progress * 3);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';

  ctx.fillStyle = '#D4AF37';
  ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(slide.badge, REEL_WIDTH / 2, REEL_HEIGHT / 2 - 120);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 46px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('THE LEASING', REEL_WIDTH / 2, REEL_HEIGHT / 2 - 48);
  ctx.fillText('COMPANY', REEL_WIDTH / 2, REEL_HEIGHT / 2 + 8);

  ctx.fillStyle = '#D4AF37';
  ctx.font = '500 26px "DM Sans", system-ui, sans-serif';
  ctx.fillText(slide.subheadline, REEL_WIDTH / 2, REEL_HEIGHT / 2 + 64);

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '600 24px "DM Sans", system-ui, sans-serif';
  ctx.fillText(slide.metrics[0] || 'www.theleasingcompany.in', REEL_WIDTH / 2, REEL_HEIGHT / 2 + 132);
  ctx.restore();
}

function drawSlideOverlay(
  ctx: CanvasRenderingContext2D,
  slide: ReelSlide,
  slideIndex: number,
  totalSlides: number,
  progress: number
): void {
  // Instagram-style top progress bar
  const barTop = 36;
  const barGap = 8;
  const barPadding = 28;
  const segW = (REEL_WIDTH - barPadding * 2 - barGap * (totalSlides - 1)) / totalSlides;
  for (let i = 0; i < totalSlides; i += 1) {
    const x = barPadding + i * (segW + barGap);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(x, barTop, segW, 5);
    if (i < slideIndex) {
      ctx.fillStyle = '#D4AF37';
      ctx.fillRect(x, barTop, segW, 5);
    } else if (i === slideIndex) {
      ctx.fillStyle = '#D4AF37';
      ctx.fillRect(x, barTop, segW * progress, 5);
    }
  }

  if (slide.kind === 'outro') return;

  // Bottom dark gradient scrim
  const scrim = ctx.createLinearGradient(0, REEL_HEIGHT * 0.56, 0, REEL_HEIGHT);
  scrim.addColorStop(0, 'rgba(15, 17, 21, 0)');
  scrim.addColorStop(1, 'rgba(15, 17, 21, 0.88)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, REEL_HEIGHT * 0.56, REEL_WIDTH, REEL_HEIGHT * 0.44);

  // Frosted dark glassmorphism lower-third card with metallic gold accent border
  const enter = Math.min(1, progress * 4);
  const offsetY = (1 - enter) * 24;
  const cardX = 32;
  const cardY = REEL_HEIGHT - 300 + offsetY;
  const cardW = REEL_WIDTH - 64;
  const cardH = 230;

  ctx.save();
  ctx.globalAlpha = enter;
  ctx.fillStyle = 'rgba(15, 17, 21, 0.78)';
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 20);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#D4AF37';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(slide.badge, cardX + 28, cardY + 46);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(slide.headline.slice(0, 30), cardX + 28, cardY + 94);

  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '500 24px "DM Sans", system-ui, sans-serif';
  ctx.fillText(slide.subheadline.slice(0, 40), cardX + 28, cardY + 132);

  if (slide.metrics.length > 0) {
    ctx.fillStyle = '#F3D478';
    ctx.font = '700 24px "DM Sans", system-ui, sans-serif';
    ctx.fillText(slide.metrics.join('  •  ').slice(0, 46), cardX + 28, cardY + 186);
  }
  ctx.restore();
}

/**
 * Renders a 720x1280 9:16 vertical animated Reel video client-side using
 * HTML5 <canvas> + MediaRecorder and triggers download. Zero server RAM load.
 */
export async function exportPropertyReelVideo(
  storyboard: ReelStoryboard,
  options: ExportReelOptions = {}
): Promise<{ blob: Blob; fileName: string; mimeType: string }> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('Video export is only available in the browser.');
  }
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Your browser does not support client-side video recording.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = REEL_WIDTH;
  canvas.height = REEL_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }

  const images = await Promise.all(
    storyboard.slides.map((s) => (s.imageUrl ? loadImageSafe(s.imageUrl) : Promise.resolve(null)))
  );

  const mimeType = pickSupportedMimeType();
  const stream = canvas.captureStream(REEL_FPS);
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onerror = () => reject(new Error('Video recording failed.'));
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    };
  });

  recorder.start();

  const totalFrames = Math.max(1, Math.round((storyboard.totalDurationMs / 1000) * REEL_FPS));
  const frameIntervalMs = Math.round(1000 / REEL_FPS);
  let frame = 0;

  for (let sIdx = 0; sIdx < storyboard.slides.length; sIdx += 1) {
    const slide = storyboard.slides[sIdx];
    const img = images[sIdx];
    const slideFrames = Math.max(1, Math.round((slide.durationMs / 1000) * REEL_FPS));

    for (let f = 0; f < slideFrames; f += 1) {
      const progress = f / Math.max(1, slideFrames - 1);
      ctx.fillStyle = '#0F1115';
      ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);

      if (slide.kind === 'outro') {
        drawOutroFrame(ctx, slide, progress);
      } else if (img) {
        const scale =
          slide.motion === 'zoom-out'
            ? 1.12 - progress * 0.08
            : slide.motion === 'pan-left'
              ? 1.1
              : 1.0 + progress * 0.1;
        const panX = slide.motion === 'pan-left' ? (0.5 - progress) * 44 : 0;
        drawCoverImage(ctx, img, scale, panX);
      }

      drawSlideOverlay(ctx, slide, sIdx, storyboard.slides.length, progress);

      frame += 1;
      options.onProgress?.(Math.min(99, Math.round((frame / totalFrames) * 100)));
      await new Promise((r) => setTimeout(r, frameIntervalMs));
    }
  }

  recorder.stop();
  const blob = await done;
  options.onProgress?.(100);

  const ext = (mimeType || '').includes('mp4') ? 'mp4' : 'webm';
  const fileName = `tlc-reel-${storyboard.slug}.${ext}`;

  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);

  return { blob, fileName, mimeType: mimeType || 'video/webm' };
}
