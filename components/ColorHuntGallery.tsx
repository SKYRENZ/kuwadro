"use client";

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';
import { downloadImage } from '@/lib/print';
import {
  type ComparisonSubmission,
  HUNT_COLORS,
} from '@/lib/colorHunt/types';

interface ColorHuntGalleryProps {
  roomCode: string;
  sessionToken: string;
  layoutName: string;
  isHost: boolean;
  onCloseRoom?: () => void;
}

function getColorInfo(colorId: string | null) {
  if (!colorId) return null;
  return HUNT_COLORS.find((c) => c.id === colorId) ?? null;
}

export default function ColorHuntGallery({
  roomCode,
  sessionToken,
  layoutName,
  isHost,
  onCloseRoom,
}: ColorHuntGalleryProps) {
  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  const [submissions, setSubmissions] = useState<ComparisonSubmission[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const loadSubmissions = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/color-hunt/rooms/${encodeURIComponent(roomCode)}/submissions`,
        {
          headers: { Authorization: `Bearer ${sessionToken}` },
          cache: 'no-store',
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        submissions?: ComparisonSubmission[];
        error?: string;
      };
      if (!res.ok || !data.submissions) {
        setError(data.error || 'Unable to load submitted layouts.');
        return;
      }
      setSubmissions(data.submissions);
    } catch {
      setError('Connection unavailable. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [roomCode, sessionToken]);

  useEffect(() => {
    const initial = setTimeout(() => {
      void loadSubmissions();
    }, 0);
    return () => clearTimeout(initial);
  }, [loadSubmissions]);

  // Keyboard navigation for full-image preview modal
  useEffect(() => {
    if (selectedIndex === null || submissions.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedIndex(null);
      } else if (e.key === 'ArrowRight') {
        setSelectedIndex((prev) =>
          prev === null ? null : (prev + 1) % submissions.length
        );
      } else if (e.key === 'ArrowLeft') {
        setSelectedIndex((prev) =>
          prev === null
            ? null
            : (prev - 1 + submissions.length) % submissions.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedIndex, submissions.length]);

  const activeEntry =
    selectedIndex !== null ? submissions[selectedIndex] ?? null : null;
  const activeColor = activeEntry
    ? getColorInfo(activeEntry.assignedColor)
    : null;

  const handleDownload = (entry: ComparisonSubmission) => {
    const safeName = entry.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const ext = entry.imageDataUrl.startsWith('data:image/webp')
      ? 'webp'
      : entry.imageDataUrl.startsWith('data:image/jpeg')
      ? 'jpg'
      : 'png';
    downloadImage(
      entry.imageDataUrl,
      `kuwadro-color-hunt-${roomCode.toLowerCase()}-${safeName || 'player'}.${ext}`
    );
  };

  if (isLoading) {
    return (
      <div className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm p-8 text-center font-bold">
        Loading comparison gallery...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#D97732] p-6 text-center flex flex-col items-center gap-3">
        <p className="font-bold text-sm">{error}</p>
        <button
          type="button"
          onClick={() => void loadSubmissions()}
          className="min-h-[42px] px-4 py-2 bg-[#D97732] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-xs font-black uppercase tracking-wider cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col gap-4 sm:gap-5">
      {/* Header Banner */}
      <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#D97732] p-4 sm:p-6 text-center">
        <span className="inline-block px-3 py-1 mb-2 text-[10px] font-black uppercase tracking-[0.2em] bg-[#16A34A] border border-[#FFE8D1] rounded-sm">
          All Players Submitted · Visual Comparison
        </span>
        <h2
          className="text-2xl sm:text-3xl font-black uppercase leading-tight"
          style={{ fontFamily: 'ui-serif, Georgia, serif' }}
        >
          Color Hunt Gallery
        </h2>
        <p className="mt-1 text-xs sm:text-sm text-[#FFE8D1]/80 font-serif italic">
          {submissions.length}{' '}
          {submissions.length === 1 ? 'entry' : 'entries'} · {layoutName} layout
        </p>
      </div>

      {/* Responsive Gallery Grid */}
      <div
        className={`grid gap-4 sm:gap-5 ${
          isMobileMode
            ? 'grid-cols-1'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        }`}
      >
        {submissions.map((entry, idx) => {
          const color = getColorInfo(entry.assignedColor);
          return (
            <article
              key={entry.id}
              className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] p-3 flex flex-col gap-2.5"
            >
              {/* Player & Color Badge */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-5 h-5 rounded-full border-2 border-[#3D2314] shrink-0"
                    style={{ backgroundColor: color?.hex ?? '#D97732' }}
                    aria-hidden="true"
                  />
                  <span className="font-black text-sm text-[#3D2314] truncate">
                    {entry.displayName}
                  </span>
                </div>
                <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 bg-[#FFE8D1] border border-[#3D2314]/40 rounded-sm text-[#3D2314] shrink-0">
                  {color?.name ?? 'Color'}
                </span>
              </div>

              {/* Completed Composition Preview */}
              <button
                type="button"
                onClick={() => setSelectedIndex(idx)}
                aria-label={`View ${entry.displayName}'s completed layout full screen`}
                className="w-full bg-[#FFE8D1] border-2 border-[#3D2314] rounded-[2px] p-1.5 cursor-pointer hover:border-[#D97732] transition-colors flex items-center justify-center overflow-hidden"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={entry.imageDataUrl}
                  alt={`${entry.displayName}'s Color Hunt entry (${color?.name ?? 'color'})`}
                  className="w-full h-auto max-h-[360px] object-contain block"
                />
              </button>

              {/* Entry Actions */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className="min-h-[38px] px-3 py-1.5 bg-[#3D2314] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm text-[11px] font-black uppercase tracking-wider cursor-pointer"
                >
                  Inspect
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(entry)}
                  className="min-h-[38px] px-3 py-1.5 bg-[#FFE8D1] text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-[11px] font-black uppercase tracking-wider cursor-pointer"
                >
                  Save
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
        <Link
          href="/color-hunt"
          className="min-h-[46px] inline-flex items-center justify-center px-6 py-2.5 bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm text-xs sm:text-sm font-black uppercase tracking-wider shadow-[4px_4px_0_0_#3D2314]"
        >
          Play Another Round
        </Link>
        {isHost && onCloseRoom && (
          <button
            type="button"
            onClick={onCloseRoom}
            className="min-h-[46px] px-6 py-2.5 bg-[#3D2314] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-xs sm:text-sm font-bold uppercase tracking-wider cursor-pointer"
          >
            Close Room
          </button>
        )}
      </div>

      {/* Full-Image Preview Modal / Lightbox */}
      {activeEntry && selectedIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${activeEntry.displayName}'s Color Hunt entry`}
          className="fixed inset-0 z-50 bg-[#2D1B11]/92 p-3 sm:p-6 flex flex-col items-center justify-center gap-3"
          onClick={() => setSelectedIndex(null)}
        >
          <div
            className="w-full max-w-3xl bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[8px_8px_0_0_#D97732] p-3 sm:p-5 flex flex-col gap-3 max-h-[92dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-5 h-5 rounded-full border-2 border-[#3D2314] shrink-0"
                  style={{ backgroundColor: activeColor?.hex ?? '#D97732' }}
                />
                <span className="font-black text-base text-[#3D2314] truncate">
                  {activeEntry.displayName}
                </span>
                <span className="text-xs font-mono uppercase text-[#6B4E31]">
                  · {activeColor?.name ?? 'Color'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIndex(null)}
                aria-label="Close preview"
                className="min-h-[38px] min-w-[38px] bg-[#3D2314] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm font-black cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Image */}
            <div className="flex-1 min-h-0 bg-[#FFE8D1] border-2 border-[#3D2314] p-2 flex items-center justify-center overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeEntry.imageDataUrl}
                alt={`${activeEntry.displayName}'s completed Color Hunt layout`}
                className="max-w-full max-h-[65dvh] w-auto h-auto object-contain block"
              />
            </div>

            {/* Prev / Save / Next */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={submissions.length <= 1}
                onClick={() =>
                  setSelectedIndex(
                    (selectedIndex - 1 + submissions.length) %
                      submissions.length
                  )
                }
                className="min-h-[42px] px-3 sm:px-4 bg-[#8B4513] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm text-xs font-black uppercase cursor-pointer disabled:opacity-40"
              >
                ← Prev
              </button>

              <button
                type="button"
                onClick={() => handleDownload(activeEntry)}
                className="min-h-[42px] px-4 bg-[#D97732] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm text-xs font-black uppercase cursor-pointer"
              >
                Save Image
              </button>

              <button
                type="button"
                disabled={submissions.length <= 1}
                onClick={() =>
                  setSelectedIndex((selectedIndex + 1) % submissions.length)
                }
                className="min-h-[42px] px-3 sm:px-4 bg-[#8B4513] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm text-xs font-black uppercase cursor-pointer disabled:opacity-40"
              >
                Next →
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
