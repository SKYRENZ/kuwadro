"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ComparisonSubmission } from '@/lib/colorHunt/types';
import {
  type CollageProgress,
  generateAuthenticatedGroupCollage,
  saveBlobToDevice,
} from '@/lib/colorHunt/collage';

interface ColorHuntCollageProps {
  roomCode: string;
  sessionToken: string;
  submissions: ReadonlyArray<ComparisonSubmission>;
}

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100));
}

export default function ColorHuntCollage({
  roomCode,
  sessionToken,
  submissions,
}: ColorHuntCollageProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const collageBlobRef = useRef<Blob | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [dimensions, setDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [isGenerating, setIsGenerating] = useState(true);
  const [progress, setProgress] = useState<CollageProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Zoom & pan state (preview only — never changes exported PNG resolution)
  const [zoom, setZoom] = useState<number>(1);
  const [fitZoom, setFitZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Pointer tracking for drag-to-pan and mobile pinch-to-zoom
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map()
  );
  const lastDragRef = useRef<{ x: number; y: number } | null>(null);
  const lastPinchDistRef = useRef<number | null>(null);

  const computeFitZoom = useCallback(
    (imgW: number, imgH: number): number => {
      const el = viewportRef.current;
      if (!el || imgW <= 0 || imgH <= 0) return 1;
      const availW = Math.max(200, el.clientWidth - 24);
      const availH = Math.max(200, el.clientHeight - 24);
      const scale = Math.min(availW / imgW, availH / imgH, 1);
      return clampZoom(scale);
    },
    []
  );

  const buildCollage = useCallback(async () => {
    setIsGenerating(true);
    setError(null);
    setSaveMessage(null);
    setProgress({ loaded: 0, total: submissions.length, phase: 'loading' });

    try {
      const result = await generateAuthenticatedGroupCollage(
        submissions,
        roomCode,
        sessionToken,
        {
          onProgress: (p) => setProgress(p),
        }
      );

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(result.blob);
      previewUrlRef.current = nextUrl;
      collageBlobRef.current = result.blob;

      setPreviewUrl(nextUrl);
      setDimensions({ width: result.width, height: result.height });

      const fitted = computeFitZoom(result.width, result.height);
      setFitZoom(fitted);
      setZoom(fitted);
      setPan({ x: 0, y: 0 });
    } catch (err: unknown) {
      console.error('Group collage generation failed:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not generate group collage. Please retry.'
      );
    } finally {
      setIsGenerating(false);
    }
  }, [submissions, roomCode, sessionToken, computeFitZoom]);

  useEffect(() => {
    const initial = setTimeout(() => {
      void buildCollage();
    }, 0);
    return () => {
      clearTimeout(initial);
    };
  }, [buildCollage]);

  // Revoke preview object URL on unmount
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      collageBlobRef.current = null;
    };
  }, []);

  // Recompute Fit zoom on viewport resize
  useEffect(() => {
    if (!dimensions) return;
    const onResize = () => {
      setFitZoom(computeFitZoom(dimensions.width, dimensions.height));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [dimensions, computeFitZoom]);

  const handleFit = () => {
    if (!dimensions) return;
    const fitted = computeFitZoom(dimensions.width, dimensions.height);
    setFitZoom(fitted);
    setZoom(fitted);
    setPan({ x: 0, y: 0 });
  };

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleZoomIn = () => setZoom((z) => clampZoom(z + ZOOM_STEP));
  const handleZoomOut = () => setZoom((z) => clampZoom(z - ZOOM_STEP));

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!previewUrl) return;
    // Allow normal page scroll unless zoomed in or holding Ctrl/Cmd (trackpad pinch)
    if (e.ctrlKey || e.metaKey || zoom > fitZoom + 0.01) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      setZoom((z) => clampZoom(z + delta));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointersRef.current.size === 1) {
      lastDragRef.current = { x: e.clientX, y: e.clientY };
      lastPinchDistRef.current = null;
    } else if (activePointersRef.current.size === 2) {
      const pts = [...activePointersRef.current.values()];
      lastPinchDistRef.current = Math.hypot(
        pts[0].x - pts[1].x,
        pts[0].y - pts[1].y
      );
      lastDragRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePointersRef.current.has(e.pointerId)) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = [...activePointersRef.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDistRef.current && lastPinchDistRef.current > 0) {
        const ratio = dist / lastPinchDistRef.current;
        setZoom((z) => clampZoom(z * ratio));
      }
      lastPinchDistRef.current = dist;
      return;
    }

    if (activePointersRef.current.size === 1 && lastDragRef.current) {
      const dx = e.clientX - lastDragRef.current.x;
      const dy = e.clientY - lastDragRef.current.y;
      lastDragRef.current = { x: e.clientX, y: e.clientY };
      setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      lastPinchDistRef.current = null;
    }
    if (activePointersRef.current.size === 1) {
      const [remaining] = [...activePointersRef.current.values()];
      lastDragRef.current = remaining;
    } else {
      lastDragRef.current = null;
    }
  };

  const handleSaveCollage = async () => {
    setSaveMessage(null);
    if (!collageBlobRef.current) {
      setError('Collage is not ready yet. Please wait or retry.');
      return;
    }
    setIsSaving(true);
    try {
      const filename = `kuwadro-color-hunt-${roomCode.toLowerCase()}-collage.png`;
      saveBlobToDevice(collageBlobRef.current, filename);
      setSaveMessage('Download initiated.');
      window.setTimeout(() => setSaveMessage(null), 3000);
    } catch (err) {
      console.error('Save collage error:', err);
      setError('Could not save group collage. Please retry.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="w-full flex flex-col gap-3 sm:gap-4">
      {/* Toolbar: Zoom controls + Save Group Collage */}
      <div className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[4px_4px_0_0_#3D2314] p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Collage zoom controls"
        >
          <button
            type="button"
            disabled={isGenerating || zoom <= MIN_ZOOM}
            onClick={handleZoomOut}
            aria-label="Zoom out"
            className="min-h-[38px] min-w-[38px] px-2.5 bg-[#FFE8D1] text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-sm font-black cursor-pointer disabled:opacity-45"
          >
            −
          </button>
          <span
            aria-live="polite"
            className="min-w-[52px] text-center font-mono text-xs font-black text-[#3D2314]"
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            disabled={isGenerating || zoom >= MAX_ZOOM}
            onClick={handleZoomIn}
            aria-label="Zoom in"
            className="min-h-[38px] min-w-[38px] px-2.5 bg-[#FFE8D1] text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-sm font-black cursor-pointer disabled:opacity-45"
          >
            +
          </button>
          <button
            type="button"
            disabled={isGenerating}
            onClick={handleFit}
            className="min-h-[38px] px-2.5 bg-[#3D2314] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm text-[11px] font-black uppercase tracking-wider cursor-pointer disabled:opacity-45"
          >
            Fit
          </button>
          <button
            type="button"
            disabled={isGenerating}
            onClick={handleReset}
            className="min-h-[38px] px-2.5 bg-[#FFE8D1] text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-[11px] font-black uppercase tracking-wider cursor-pointer disabled:opacity-45"
          >
            100%
          </button>
        </div>

        <button
          type="button"
          disabled={isGenerating || isSaving || !previewUrl}
          onClick={() => void handleSaveCollage()}
          className="w-full sm:w-auto min-h-[42px] px-5 py-2 bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_0_#3D2314] cursor-pointer disabled:opacity-50"
        >
          {isSaving ? 'Saving...' : 'Save Group Collage'}
        </button>
      </div>

      {saveMessage && (
        <p
          role="status"
          className="text-xs font-bold text-[#166534] text-center"
        >
          {saveMessage}
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="bg-[#3D2314] text-[#FFE8D1] border-2 border-[#D97732] px-4 py-3 rounded-sm text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void buildCollage()}
            className="min-h-[34px] px-3 py-1 bg-[#D97732] text-[#FFE8D1] rounded-sm text-[11px] font-black uppercase cursor-pointer"
          >
            Retry Collage
          </button>
        </div>
      )}

      {/* Interactive Zoom & Pan Viewport */}
      <div
        ref={viewportRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        className="relative w-full h-[60dvh] sm:h-[68dvh] min-h-[300px] bg-[#2D1B11] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] overflow-hidden flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing"
      >
        {isGenerating ? (
          <div className="p-6 text-center text-[#FFE8D1] flex flex-col items-center gap-2">
            <span className="text-sm font-black uppercase tracking-wider">
              {progress?.phase === 'loading'
                ? `Loading layouts (${progress.loaded}/${progress.total})...`
                : progress?.phase === 'composing'
                ? 'Composing group collage...'
                : 'Exporting PNG...'}
            </span>
            <span className="text-xs text-[#FFE8D1]/70 font-serif italic">
              Generated privately on your device
            </span>
          </div>
        ) : previewUrl && dimensions ? (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className="will-change-transform flex items-center justify-center"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt={`Group collage for Color Hunt room ${roomCode}`}
              width={dimensions.width}
              height={dimensions.height}
              draggable={false}
              className="max-w-none block shadow-2xl"
            />
          </div>
        ) : null}
      </div>

      <p className="text-[11px] font-mono text-[#6B4E31] text-center">
        Pinch or use +/− to zoom · Drag to pan · Export keeps full resolution
        {dimensions ? ` (${dimensions.width}×${dimensions.height} px)` : ''}
      </p>
    </div>
  );
}
