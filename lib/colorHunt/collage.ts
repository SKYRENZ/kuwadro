/**
 * Color Hunt Group Collage engine & reliable client-side download helpers.
 * Pure browser utilities — keeps collage generation 100% client-side with
 * zero unnecessary server uploads.
 */

import {
  type ComparisonSubmission,
  getHuntColorById,
} from '@/lib/colorHunt/types';

export interface CollageProgress {
  loaded: number;
  total: number;
  phase: 'loading' | 'composing' | 'exporting';
}

export interface GeneratedCollage {
  blob: Blob;
  width: number;
  height: number;
}

const MAX_COLLAGE_WIDTH = 2200;
const MAX_COLLAGE_HEIGHT = 2800;

/**
 * Fetches a submission image as a Blob so downloads and Canvas composition
 * work reliably across desktop and mobile browsers without CORS tainting.
 */
export async function fetchSubmissionBlob(
  entry: ComparisonSubmission,
  roomCode: string,
  sessionToken: string
): Promise<Blob> {
  // Local data URL (offline / in-memory fallback)
  if (entry.imageDataUrl.startsWith('data:')) {
    const res = await fetch(entry.imageDataUrl);
    if (!res.ok) {
      throw new Error(`Could not read ${entry.displayName}'s image.`);
    }
    return res.blob();
  }

  // Prefer same-origin authenticated proxy route (guaranteed CORS-safe & private)
  const proxyUrl = `/api/color-hunt/rooms/${encodeURIComponent(
    roomCode
  )}/submissions/${encodeURIComponent(entry.id)}/image`;
  const proxyRes = await fetch(proxyUrl, {
    headers: { Authorization: `Bearer ${sessionToken}` },
    cache: 'no-store',
  });

  if (proxyRes.ok) {
    return proxyRes.blob();
  }

  // Fallback to signed URL with CORS if proxy route returned non-OK
  if (entry.imageDataUrl.startsWith('http')) {
    const directRes = await fetch(entry.imageDataUrl, {
      mode: 'cors',
      cache: 'no-store',
    });
    if (directRes.ok) {
      return directRes.blob();
    }
  }

  throw new Error(
    `Could not download ${entry.displayName}'s image. Please check your connection and retry.`
  );
}

/**
 * Reliably saves a Blob to the user's device using an object URL and
 * delayed revocation so mobile Safari/Chrome do not abort the download.
 */
export function saveBlobToDevice(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Delay revoke so browsers finish initiating the save stream
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 5000);
}

function getExtensionForBlob(blob: Blob, fallback = 'png'): string {
  if (blob.type === 'image/webp') return 'webp';
  if (blob.type === 'image/jpeg') return 'jpg';
  if (blob.type === 'image/png') return 'png';
  return fallback;
}

export async function downloadSubmissionEntry(
  entry: ComparisonSubmission,
  roomCode: string,
  sessionToken: string
): Promise<void> {
  const blob = await fetchSubmissionBlob(entry, roomCode, sessionToken);
  const safeName =
    entry.displayName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'player';
  const ext = getExtensionForBlob(blob, 'png');
  const filename = `kuwadro-color-hunt-${roomCode.toLowerCase()}-${safeName}.${ext}`;
  saveBlobToDevice(blob, filename);
}

/**
 * Calculates a balanced columns × rows grid for any number of players (1..N).
 * Never hardcodes a 9-player maximum.
 */
export function calculateCollageGrid(count: number): {
  cols: number;
  rows: number;
} {
  if (count <= 1) return { cols: 1, rows: 1 };
  if (count === 2) return { cols: 2, rows: 1 };
  if (count <= 4) return { cols: 2, rows: 2 };
  if (count <= 6) return { cols: 3, rows: 2 };
  if (count <= 9) return { cols: 3, rows: 3 };
  if (count <= 12) return { cols: 4, rows: 3 };
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  return { cols, rows };
}

function loadImageFromObjectUrl(
  url: string,
  playerName: string
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error(`Failed to decode ${playerName}'s image.`));
    img.src = url;
  });
}

function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const srcRatio = img.naturalWidth / img.naturalHeight;
  const dstRatio = w / h;

  let drawW = w;
  let drawH = h;
  if (srcRatio > dstRatio) {
    drawH = w / srcRatio;
  } else {
    drawW = h * srcRatio;
  }

  const drawX = x + (w - drawW) / 2;
  const drawY = y + (h - drawH) / 2;
  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

/**
 * Generates a high-quality PNG Group Collage Blob containing every completed
 * Color Hunt submission with player names, assigned colors, and borders.
 */
export async function generateGroupCollage(
  submissions: ReadonlyArray<ComparisonSubmission>,
  roomCode: string,
  options?: {
    dateLabel?: string;
    onProgress?: (progress: CollageProgress) => void;
  }
): Promise<GeneratedCollage> {
  if (submissions.length === 0) {
    throw new Error('No completed submissions are available for the collage.');
  }

  const tempUrls: string[] = [];
  const canvas = document.createElement('canvas');

  try {
    // 1. Fetch & decode every submission image (fail fast if any image cannot load)
    const loaded: Array<{ entry: ComparisonSubmission; img: HTMLImageElement }> =
      [];

    for (let i = 0; i < submissions.length; i += 1) {
      const entry = submissions[i];
      options?.onProgress?.({
        loaded: i,
        total: submissions.length,
        phase: 'loading',
      });

      const blob = await fetchSubmissionBlob(
        entry,
        roomCode,
        '' /* unused for local */,
      ).catch(() => {
        throw new Error(
          `Could not load ${entry.displayName}'s image. Please retry.`
        );
      });

      const objectUrl = URL.createObjectURL(blob);
      tempUrls.push(objectUrl);
      const img = await loadImageFromObjectUrl(objectUrl, entry.displayName);
      loaded.push({ entry, img });
    }

    return await composeCollageFromLoadedImages(
      loaded,
      roomCode,
      canvas,
      options
    );
  } finally {
    tempUrls.forEach((url) => URL.revokeObjectURL(url));
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Authenticated version of generateGroupCollage that passes the room bearer token.
 */
export async function generateAuthenticatedGroupCollage(
  submissions: ReadonlyArray<ComparisonSubmission>,
  roomCode: string,
  sessionToken: string,
  options?: {
    dateLabel?: string;
    onProgress?: (progress: CollageProgress) => void;
  }
): Promise<GeneratedCollage> {
  if (submissions.length === 0) {
    throw new Error('No completed submissions are available for the collage.');
  }

  const tempUrls: string[] = [];
  const canvas = document.createElement('canvas');

  try {
    const loaded: Array<{ entry: ComparisonSubmission; img: HTMLImageElement }> =
      [];

    for (let i = 0; i < submissions.length; i += 1) {
      const entry = submissions[i];
      options?.onProgress?.({
        loaded: i,
        total: submissions.length,
        phase: 'loading',
      });

      const blob = await fetchSubmissionBlob(entry, roomCode, sessionToken);
      const objectUrl = URL.createObjectURL(blob);
      tempUrls.push(objectUrl);
      const img = await loadImageFromObjectUrl(objectUrl, entry.displayName);
      loaded.push({ entry, img });
    }

    return await composeCollageFromLoadedImages(
      loaded,
      roomCode,
      canvas,
      options
    );
  } finally {
    tempUrls.forEach((url) => URL.revokeObjectURL(url));
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function composeCollageFromLoadedImages(
  loaded: ReadonlyArray<{ entry: ComparisonSubmission; img: HTMLImageElement }>,
  roomCode: string,
  canvas: HTMLCanvasElement,
  options?: {
    dateLabel?: string;
    onProgress?: (progress: CollageProgress) => void;
  }
): Promise<GeneratedCollage> {
  options?.onProgress?.({
    loaded: loaded.length,
    total: loaded.length,
    phase: 'composing',
  });

  const { cols, rows } = calculateCollageGrid(loaded.length);
  const outerPad = 56;
  const headerH = 148;
  const footerH = 72;
  const gap = cols >= 4 ? 24 : 32;

  // Base cell geometry (square-ish neutral slot fits both portrait strips & landscape frames)
  const cardPad = 18;
  const cardLabelH = 54;
  const baseCellW = cols === 2 ? 780 : cols === 3 ? 600 : 480;
  const baseCellH = cols === 2 ? 720 : cols === 3 ? 600 : 480;

  const rawW = outerPad * 2 + cols * baseCellW + (cols - 1) * gap;
  const rawH =
    outerPad + headerH + rows * baseCellH + (rows - 1) * gap + footerH + outerPad;

  // Bound dimensions to keep browser memory safe on large rooms & mobile Safari
  const scale = Math.min(
    1,
    MAX_COLLAGE_WIDTH / rawW,
    MAX_COLLAGE_HEIGHT / rawH
  );

  canvas.width = Math.max(1, Math.round(rawW * scale));
  canvas.height = Math.max(1, Math.round(rawH * scale));

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize collage canvas.');
  }

  ctx.scale(scale, scale);

  // Retro parchment background
  ctx.fillStyle = '#EFE6D5';
  ctx.fillRect(0, 0, rawW, rawH);

  // Vintage double border
  ctx.strokeStyle = '#3D2314';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, rawW - 24, rawH - 24);
  ctx.strokeStyle = '#D97732';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, rawW - 48, rawH - 48);

  // Header: "COLOR HUNT MEMORIES" + room code + date
  ctx.textAlign = 'center';
  ctx.fillStyle = '#3D2314';
  ctx.font = '900 54px ui-serif, Georgia, serif';
  ctx.fillText('COLOR HUNT MEMORIES', rawW / 2, outerPad + 48);

  // Accent bar
  ctx.fillStyle = '#D97732';
  ctx.fillRect(rawW / 2 - 90, outerPad + 64, 180, 6);

  const dateText = options?.dateLabel ?? new Date().toLocaleDateString();
  ctx.fillStyle = '#6B4E31';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(
    `${roomCode.toUpperCase()}  ·  ${dateText}  ·  ${loaded.length} ${
      loaded.length === 1 ? 'PLAYER' : 'PLAYERS'
    }`,
    rawW / 2,
    outerPad + 108
  );

  // Draw each player's card in balanced grid order (last partial row centered)
  const gridStartY = outerPad + headerH;
  for (let i = 0; i < loaded.length; i += 1) {
    const { entry, img } = loaded[i];
    const row = Math.floor(i / cols);
    const col = i % cols;

    // Center the last row when it has fewer items than cols
    const itemsInRow =
      row === rows - 1 ? loaded.length - row * cols : cols;
    const rowTotalW = itemsInRow * baseCellW + (itemsInRow - 1) * gap;
    const rowStartX = (rawW - rowTotalW) / 2;

    const cellX = rowStartX + col * (baseCellW + gap);
    const cellY = gridStartY + row * (baseCellH + gap);

    const color = getHuntColorById(entry.assignedColor);
    const borderHex = color?.hex ?? '#3D2314';

    // Offset retro shadow
    ctx.fillStyle = '#3D2314';
    ctx.fillRect(cellX + 8, cellY + 8, baseCellW, baseCellH);

    // Card background
    ctx.fillStyle = '#FFE8D1';
    ctx.fillRect(cellX, cellY, baseCellW, baseCellH);

    // Player-assigned color border + subtle dark outline for light colors
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(cellX + 5, cellY + 5, baseCellW - 10, baseCellH - 10);
    ctx.strokeStyle = '#3D2314';
    ctx.lineWidth = 3;
    ctx.strokeRect(cellX, cellY, baseCellW, baseCellH);

    // Label bar (player color swatch + name + color name)
    const labelY = cellY + 14;
    const dotRadius = 11;
    const dotX = cellX + cardPad + dotRadius;
    const dotY = labelY + cardLabelH / 2 - 2;

    ctx.beginPath();
    ctx.arc(dotX, dotY, dotRadius, 0, Math.PI * 2);
    ctx.fillStyle = borderHex;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#3D2314';
    ctx.stroke();

    // Player name (left-aligned, truncated gracefully)
    ctx.textAlign = 'left';
    ctx.fillStyle = '#3D2314';
    ctx.font = 'bold 26px ui-serif, Georgia, serif';
    const maxNameW = baseCellW - cardPad * 2 - 170;
    const truncatedName = truncateText(ctx, entry.displayName, maxNameW);
    ctx.fillText(truncatedName, dotX + dotRadius + 12, dotY + 9);

    // Color label (right-aligned)
    ctx.textAlign = 'right';
    ctx.fillStyle = '#6B4E31';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(
      (color?.name ?? 'COLOR').toUpperCase(),
      cellX + baseCellW - cardPad,
      dotY + 6
    );

    // Contain-fit submitted photo layout (never crops or stretches)
    const imgBoxX = cellX + cardPad;
    const imgBoxY = cellY + cardLabelH + 16;
    const imgBoxW = baseCellW - cardPad * 2;
    const imgBoxH = baseCellH - cardLabelH - cardPad - 18;

    ctx.fillStyle = '#E2D2B8';
    ctx.fillRect(imgBoxX, imgBoxY, imgBoxW, imgBoxH);

    drawImageContain(ctx, img, imgBoxX + 6, imgBoxY + 6, imgBoxW - 12, imgBoxH - 12);
  }

  // Footer branding
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(61, 35, 20, 0.55)';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('KUWADRO  ·  kuwadro.vercel.app', rawW / 2, rawH - outerPad + 6);

  options?.onProgress?.({
    loaded: loaded.length,
    total: loaded.length,
    phase: 'exporting',
  });

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png', 1.0)
  );

  if (!blob) {
    throw new Error('Failed to export group collage image.');
  }

  return {
    blob,
    width: canvas.width,
    height: canvas.height,
  };
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}
