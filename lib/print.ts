/**
 * Print utility functions — handles aspect-ratio-safe image composition
 * for solo, grid, vertical strip, and horizontal strip layouts.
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
    // Source is wider — crop sides
    sw = img.naturalHeight * dstRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else if (srcRatio < dstRatio) {
    // Source is taller — crop top/bottom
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

/**
 * Composites captured images into the selected Kuwadro layout frame.
 */
export const generatePrintImage = async (
  images: string[],
  layoutId: string
): Promise<string> => {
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

  // 1. Background (parchment)
  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Decorative outer border for photo strips
  if (layout.type === 'strip' && borderColor) {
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

    if (slotBorderWidth && borderColor) {
      ctx.fillStyle = borderColor;
      ctx.fillRect(
        x - slotBorderWidth,
        y - slotBorderWidth,
        photoWidth + slotBorderWidth * 2,
        photoHeight + slotBorderWidth * 2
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

  return canvas.toDataURL('image/png', 1.0);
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
