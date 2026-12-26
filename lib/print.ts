/**
 * Print utility functions — handles aspect-ratio-safe image composition
 * for solo, grid, vertical strip, and horizontal strip layouts.
 *
 * - generatePrintImage(): Full-resolution lossless PNG for local downloads.
 * - generateSubmissionBlob(): Optimized WebP/JPEG Blob for network submissions
 *   (keeps payloads well below Vercel's 4.5 MB serverless body limit).
 */

import { getExportDimensions, getLayoutById } from '@/lib/layouts';

/**
 * Draws an image into a target rectangle using center-crop ("object-cover")
 * so photos are never stretched or distorted.
 */
function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const srcRatio = img.naturalWidth / img.naturalHeight;
  const dstRatio = dw / dh;

  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;

  if (srcRatio > dstRatio) {
    sw = img.naturalHeight * dstRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else if (srcRatio < dstRatio) {
    sh = img.naturalWidth / dstRatio;
    sy = (img.naturalHeight - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function loadImage(src: string, index: number): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error(`Failed to load image at index ${index}`));
    img.src = src;
  });
}

export interface ComposeLayoutOptions {
  /** Optional validated hex border color (used by Color Hunt player assignments) */
  borderColorHex?: string;
}

const SAFE_HEX_PATTERN = /^#[0-9A-Fa-f]{6}$/;

async function composeLayoutCanvas(
  images: string[],
  layoutId: string,
  options?: ComposeLayoutOptions
): Promise<HTMLCanvasElement> {
  if (!images || images.length === 0) {
    throw new Error('No images provided to compose.');
  }

  const layout = getLayoutById(layoutId);
  const {
    photoWidth,
    photoHeight,
    padding,
    spacing,
    bottomReserved,
    backgroundColor,
    borderColor,
    slotBorderWidth,
  } = layout.export;
  const { width, height } = getExportDimensions(layout);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context failed');
  }

  const customBorder =
    options?.borderColorHex && SAFE_HEX_PATTERN.test(options.borderColorHex)
      ? options.borderColorHex
      : null;

  // 1. Background (parchment)
  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Outer border: player assigned color when provided (Color Hunt), or strip border
  if (customBorder) {
    const outerStroke = 20;
    ctx.strokeStyle = customBorder;
    ctx.lineWidth = outerStroke;
    ctx.strokeRect(
      outerStroke / 2,
      outerStroke / 2,
      canvas.width - outerStroke,
      canvas.height - outerStroke
    );
    // Subtle dark inner/outer hairline keeps light colors visible and crisp
    ctx.strokeStyle = 'rgba(61, 35, 20, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, canvas.width - 3, canvas.height - 3);
    ctx.strokeRect(
      outerStroke,
      outerStroke,
      canvas.width - outerStroke * 2,
      canvas.height - outerStroke * 2
    );
  } else if (layout.type === 'strip' && borderColor) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
  }

  // 2. Load and draw images in order matching the selected layout grid
  const loadedImages = await Promise.all(
    images.slice(0, layout.count).map((src, i) => loadImage(src, i))
  );

  loadedImages.forEach((img, i) => {
    const col = i % layout.cols;
    const row = Math.floor(i / layout.cols);

    const x = padding + col * (photoWidth + spacing);
    const y = padding + row * (photoHeight + spacing);

    const activeSlotColor = customBorder ?? borderColor;
    const activeSlotWidth = customBorder ? 4 : slotBorderWidth;

    if (activeSlotWidth && activeSlotColor) {
      ctx.fillStyle = activeSlotColor;
      ctx.fillRect(
        x - activeSlotWidth,
        y - activeSlotWidth,
        photoWidth + activeSlotWidth * 2,
        photoHeight + activeSlotWidth * 2
      );
    }

    drawImageCover(ctx, img, x, y, photoWidth, photoHeight);
  });

  // 3. Draw Kuwadro branding in the bottom margin
  const footerCenterY = canvas.height - bottomReserved / 2;
  const isNarrow = canvas.width < 760;

  ctx.fillStyle = '#3D2314';
  ctx.font = `bold ${isNarrow ? 38 : 48}px ui-serif, Georgia, serif`;
  ctx.fillText('KUWADRO', padding, footerCenterY - 2);

  ctx.fillStyle = 'rgba(61, 35, 20, 0.6)';
  ctx.font = `${isNarrow ? 17 : 20}px monospace`;
  ctx.fillText('kuwadro.vercel.app', padding, footerCenterY + 28);

  ctx.fillStyle = 'rgba(61, 35, 20, 0.45)';
  ctx.font = `${isNarrow ? 18 : 22}px monospace`;
  const date = new Date().toLocaleDateString();
  const dateWidth = ctx.measureText(date).width;
  ctx.fillText(date, canvas.width - padding - dateWidth, footerCenterY + 8);

  return canvas;
}

/**
 * Full-resolution lossless PNG for local Photo Booth downloads (unchanged quality).
 */
export const generatePrintImage = async (
  images: string[],
  layoutId: string,
  options?: ComposeLayoutOptions
): Promise<string> => {
  const canvas = await composeLayoutCanvas(images, layoutId, options);
  return canvas.toDataURL('image/png', 1.0);
};

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

function scaleCanvas(
  source: HTMLCanvasElement,
  maxEdge: number
): HTMLCanvasElement {
  const longest = Math.max(source.width, source.height);
  if (longest <= maxEdge) return source;

  const scale = maxEdge / longest;
  const target = document.createElement('canvas');
  target.width = Math.max(1, Math.round(source.width * scale));
  target.height = Math.max(1, Math.round(source.height * scale));
  const ctx = target.getContext('2d');
  if (!ctx) return source;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, target.width, target.height);
  return target;
}

const SUBMISSION_MAX_TARGET_BYTES = 950 * 1024; // Target ~950 KB raw
const SUBMISSION_HARD_LIMIT_BYTES = 2.8 * 1024 * 1024; // Safety cap well below Vercel 4.5 MB

/**
 * Generates an optimized WebP/JPEG Blob strictly for Color Hunt submissions.
 * Never alters local download quality in generatePrintImage().
 */
export const generateSubmissionBlob = async (
  images: string[],
  layoutId: string,
  options?: ComposeLayoutOptions
): Promise<Blob> => {
  const fullCanvas = await composeLayoutCanvas(images, layoutId, options);
  const attempts: Array<{ maxEdge: number; quality: number }> = [
    { maxEdge: 1440, quality: 0.84 },
    { maxEdge: 1280, quality: 0.74 },
    { maxEdge: 1080, quality: 0.64 },
  ];

  // Prefer WebP when supported, fallback to JPEG
  const mimeCandidates = ['image/webp', 'image/jpeg'];
  let bestBlob: Blob | null = null;

  for (const { maxEdge, quality } of attempts) {
    const scaled = scaleCanvas(fullCanvas, maxEdge);
    for (const mime of mimeCandidates) {
      const blob = await canvasToBlob(scaled, mime, quality);
      if (!blob || blob.type !== mime) continue;
      if (!bestBlob || blob.size < bestBlob.size) {
        bestBlob = blob;
      }
      if (blob.size <= SUBMISSION_MAX_TARGET_BYTES) {
        return blob;
      }
    }
  }

  if (bestBlob && bestBlob.size <= SUBMISSION_HARD_LIMIT_BYTES) {
    return bestBlob;
  }

  throw new Error('Your photo is too large. Please try again.');
};

/**
 * Triggers a download of the provided data URL.
 */
export const downloadImage = (dataUrl: string, filename: string) => {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
};
