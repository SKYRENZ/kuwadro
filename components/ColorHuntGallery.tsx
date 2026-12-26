"use client";

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';
import ColorHuntCollage from '@/components/ColorHuntCollage';
import { downloadSubmissionEntry } from '@/lib/colorHunt/collage';
import {
  type ComparisonSubmission,
  type GameRoomPublic,
  type GameRoomStatus,
  getHuntColorById,
  type VotingSummary,
} from '@/lib/colorHunt/types';

interface ColorHuntGalleryProps {
  roomCode: string;
  sessionToken: string;
  currentPlayerId: string | null;
  layoutName: string;
  roomStatus: GameRoomStatus;
  votingEnabled: boolean;
  isHost: boolean;
  onStartVoting?: () => void;
  onRoomUpdate?: (room: GameRoomPublic) => void;
  onCloseRoom?: () => void;
}

export default function ColorHuntGallery({
  roomCode,
  sessionToken,
  currentPlayerId,
  layoutName,
  roomStatus,
  votingEnabled,
  isHost,
  onStartVoting,
  onRoomUpdate,
  onCloseRoom,
}: ColorHuntGalleryProps) {
  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  const [submissions, setSubmissions] = useState<ComparisonSubmission[]>([]);
  const [votingSummary, setVotingSummary] = useState<VotingSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'individual' | 'collage'>('individual');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [confirmVoteTarget, setConfirmVoteTarget] =
    useState<ComparisonSubmission | null>(null);
  const [isVoting, setIsVoting] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Refs prevent unstable parent callbacks / polling from causing flicker loops
  const onRoomUpdateRef = useRef(onRoomUpdate);
  const hasLoadedOnceRef = useRef(false);
  const inFlightRef = useRef(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    onRoomUpdateRef.current = onRoomUpdate;
  }, [onRoomUpdate]);

  const loadSubmissions = useCallback(
    async (silent = false) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      const currentRequestId = ++requestIdRef.current;

      const shouldShowFullLoader = !silent && !hasLoadedOnceRef.current;
      if (shouldShowFullLoader) setIsLoading(true);
      if (!silent) setError(null);

      try {
        const res = await fetch(
          `/api/color-hunt/rooms/${encodeURIComponent(roomCode)}/submissions`,
          {
            headers: { Authorization: `Bearer ${sessionToken}` },
            cache: 'no-store',
          }
        );
        const data = (await res.json().catch(() => ({}))) as {
          room?: GameRoomPublic;
          submissions?: ComparisonSubmission[];
          votingSummary?: VotingSummary;
          error?: string;
        };

        // Ignore stale responses
        if (currentRequestId !== requestIdRef.current) return;

        if (!res.ok || !data.submissions) {
          if (!hasLoadedOnceRef.current) {
            setError(data.error || 'Unable to load submitted layouts.');
          }
          return;
        }

        // Preserve previously loaded signed URLs for unchanged entries so <img>
        // elements never reload or flicker on background refreshes.
        setSubmissions((prev) => {
          const existingUrls = new Map(
            prev
              .filter((item) => Boolean(item.imageDataUrl))
              .map((item) => [item.id, item.imageDataUrl])
          );
          return data.submissions!.map((item) => {
            const stableUrl = existingUrls.get(item.id) ?? item.imageDataUrl;
            return { ...item, imageDataUrl: stableUrl };
          });
        });

        hasLoadedOnceRef.current = true;
        if (data.votingSummary) setVotingSummary(data.votingSummary);
        if (data.room && onRoomUpdateRef.current) {
          onRoomUpdateRef.current(data.room);
        }
      } catch {
        if (!hasLoadedOnceRef.current) {
          setError('Connection unavailable. Please try again.');
        }
      } finally {
        if (currentRequestId === requestIdRef.current) {
          inFlightRef.current = false;
          if (shouldShowFullLoader) setIsLoading(false);
        }
      }
    },
    [roomCode, sessionToken]
  );

  // Initial load once per room/session
  useEffect(() => {
    const initial = setTimeout(() => {
      void loadSubmissions(hasLoadedOnceRef.current);
    }, 0);
    return () => clearTimeout(initial);
  }, [loadSubmissions]);

  // Silent metadata refresh when stage transitions (never blanks the gallery)
  useEffect(() => {
    if (!hasLoadedOnceRef.current) return;
    const t = setTimeout(() => {
      void loadSubmissions(true);
    }, 0);
    return () => clearTimeout(t);
  }, [roomStatus, loadSubmissions]);

  // Poll silently while in voting stage so progress & results sync live
  useEffect(() => {
    if (roomStatus !== 'voting') return;
    const id = setInterval(() => {
      void loadSubmissions(true);
    }, 2500);
    return () => clearInterval(id);
  }, [roomStatus, loadSubmissions]);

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

  const handleConfirmVote = async () => {
    if (!confirmVoteTarget) return;
    setIsVoting(true);
    setVoteError(null);
    try {
      const res = await fetch(
        `/api/color-hunt/rooms/${encodeURIComponent(roomCode)}/vote`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionToken}`,
          },
          body: JSON.stringify({ targetPlayerId: confirmVoteTarget.playerId }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        room?: GameRoomPublic;
        votingSummary?: VotingSummary;
        error?: string;
      };
      if (!res.ok) {
        setVoteError(data.error || 'Could not submit your vote.');
        setConfirmVoteTarget(null);
        return;
      }
      if (data.votingSummary) setVotingSummary(data.votingSummary);
      if (data.room && onRoomUpdate) onRoomUpdate(data.room);
      setConfirmVoteTarget(null);
      void loadSubmissions(true);
    } catch {
      setVoteError('Connection unavailable. Please retry your vote.');
      setConfirmVoteTarget(null);
    } finally {
      setIsVoting(false);
    }
  };

  const activeEntry =
    selectedIndex !== null ? submissions[selectedIndex] ?? null : null;
  const activeColor = activeEntry
    ? getHuntColorById(activeEntry.assignedColor)
    : null;

  const handleDownload = async (entry: ComparisonSubmission) => {
    setDownloadError(null);
    setDownloadingId(entry.id);
    try {
      await downloadSubmissionEntry(entry, roomCode, sessionToken);
    } catch (err: unknown) {
      console.error('Individual download failed:', err);
      setDownloadError(
        err instanceof Error
          ? err.message
          : 'Could not download this image. Please try again.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  const isVotingStage = roomStatus === 'voting';
  const isResultsStage = roomStatus === 'results';
  const viewerHasVoted = Boolean(votingSummary?.viewerHasVoted);

  if (isLoading) {
    return (
      <div className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm p-8 text-center font-bold">
        Loading gallery...
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#D97732] p-6 text-center flex flex-col items-center gap-3">
        <p className="font-bold text-sm">{error}</p>
        <button
          type="button"
          onClick={() => void loadSubmissions(false)}
          className="min-h-[42px] px-4 py-2 bg-[#D97732] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-xs font-black uppercase tracking-wider cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const winners = isResultsStage
    ? submissions.filter((s) => s.isWinner)
    : [];

  return (
    <div className="w-full flex flex-col gap-4 sm:gap-5">
      {/* Stage Banner */}
      <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#D97732] p-4 sm:p-6 text-center flex flex-col items-center gap-2">
        <span className="inline-block px-3 py-1 text-[10px] font-black uppercase tracking-[0.2em] bg-[#16A34A] border border-[#FFE8D1] rounded-sm">
          {isResultsStage
            ? votingSummary?.isTie
              ? "Voting Complete · It's a Tie!"
              : 'Voting Complete · Results'
            : isVotingStage
            ? 'Voting Stage · Pick Your Favorite'
            : 'All Players Submitted · Visual Comparison'}
        </span>

        <h2
          className="text-2xl sm:text-3xl font-black uppercase leading-tight"
          style={{ fontFamily: 'ui-serif, Georgia, serif' }}
        >
          {isResultsStage
            ? 'Color Hunt Results'
            : isVotingStage
            ? 'Cast Your Vote'
            : 'Color Hunt Gallery'}
        </h2>

        <p className="text-xs sm:text-sm text-[#FFE8D1]/80 font-serif italic">
          {isResultsStage && winners.length > 0
            ? winners.length > 1
              ? `Tied for first: ${winners.map((w) => w.displayName).join(' & ')}`
              : `Winner: ${winners[0].displayName}`
            : isVotingStage && votingSummary
            ? `${votingSummary.votesCast} of ${votingSummary.totalEligibleVoters} players have voted.`
            : `${submissions.length} ${submissions.length === 1 ? 'entry' : 'entries'} · ${layoutName} layout`}
        </p>

        {/* Voting progress wait hint */}
        {isVotingStage && viewerHasVoted && (
          <p className="mt-1 px-3 py-1 bg-[#2D1B11] border border-[#D97732] rounded-sm text-xs text-[#FFE8D1]">
            Your vote is locked! Waiting for remaining players...
          </p>
        )}

        {/* Host trigger to begin voting after reviewing comparison */}
        {roomStatus === 'comparison' && votingEnabled && isHost && onStartVoting && (
          <button
            type="button"
            onClick={onStartVoting}
            className="mt-2 min-h-[46px] px-6 py-2.5 bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm font-black text-xs sm:text-sm uppercase tracking-widest shadow-[3px_3px_0_0_#FFE8D1] cursor-pointer"
          >
            Start Voting →
          </button>
        )}
        {roomStatus === 'comparison' && votingEnabled && !isHost && (
          <p className="mt-1 text-[11px] text-[#FFE8D1]/70 font-serif italic">
            The host can start voting once everyone finishes comparing.
          </p>
        )}
      </div>

      {voteError && (
        <div
          role="alert"
          className="bg-[#3D2314] text-[#FFE8D1] border-2 border-[#D97732] px-4 py-2.5 rounded-sm text-xs sm:text-sm flex items-center justify-between gap-2"
        >
          <span>{voteError}</span>
          <button
            type="button"
            onClick={() => setVoteError(null)}
            aria-label="Dismiss error"
            className="font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* View Mode Switcher: Individual vs Group Collage */}
      {submissions.length > 0 && (
        <div
          role="tablist"
          aria-label="Comparison view mode"
          className="w-fit mx-auto bg-[#E2D2B8] border-[3px] border-[#3D2314] rounded-sm p-1 flex items-center gap-1 shadow-[3px_3px_0_0_#3D2314]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'individual'}
            onClick={() => setViewMode('individual')}
            className={`min-h-[38px] px-4 py-1.5 rounded-[2px] text-xs font-black uppercase tracking-wider cursor-pointer transition-colors ${
              viewMode === 'individual'
                ? 'bg-[#D97732] text-[#FFE8D1]'
                : 'bg-transparent text-[#3D2314] hover:bg-[#FFE8D1]/70'
            }`}
          >
            Individual
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'collage'}
            onClick={() => setViewMode('collage')}
            className={`min-h-[38px] px-4 py-1.5 rounded-[2px] text-xs font-black uppercase tracking-wider cursor-pointer transition-colors ${
              viewMode === 'collage'
                ? 'bg-[#D97732] text-[#FFE8D1]'
                : 'bg-transparent text-[#3D2314] hover:bg-[#FFE8D1]/70'
            }`}
          >
            Group Collage
          </button>
        </div>
      )}

      {downloadError && (
        <div
          role="alert"
          className="bg-[#3D2314] text-[#FFE8D1] border-2 border-[#D97732] px-4 py-2.5 rounded-sm text-xs sm:text-sm flex items-center justify-between gap-2"
        >
          <span>{downloadError}</span>
          <button
            type="button"
            onClick={() => setDownloadError(null)}
            aria-label="Dismiss error"
            className="font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {viewMode === 'collage' ? (
        <div className="w-full flex flex-col gap-3">
          {isVotingStage && !viewerHasVoted && (
            <p className="text-center text-xs font-serif italic text-[#6B4E31]">
              Switch back to <strong>Individual</strong> view to cast your vote.
            </p>
          )}
          <ColorHuntCollage
            roomCode={roomCode}
            sessionToken={sessionToken}
            submissions={submissions}
          />
        </div>
      ) : (
        /* Responsive Individual Gallery Grid */
        <div
          className={`grid gap-4 sm:gap-5 ${
            isMobileMode
              ? 'grid-cols-1'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          }`}
        >
        {submissions.map((entry, idx) => {
          const color = getHuntColorById(entry.assignedColor);
          const isSelf = entry.playerId === currentPlayerId;
          const isMyVote = votingSummary?.viewerTargetPlayerId === entry.playerId;

          return (
            <article
              key={entry.id}
              className={`bg-[#E2D2B8] border-4 rounded-sm shadow-[6px_6px_0_0_#3D2314] p-3 flex flex-col gap-2.5 ${
                isResultsStage && entry.isWinner
                  ? 'border-[#D97732] ring-2 ring-[#3D2314]'
                  : isMyVote
                  ? 'border-[#16A34A]'
                  : 'border-[#3D2314]'
              }`}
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
                    {isSelf ? ' (You)' : ''}
                  </span>
                </div>
                <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 bg-[#FFE8D1] border border-[#3D2314]/40 rounded-sm text-[#3D2314] shrink-0">
                  {color?.name ?? 'Color'}
                </span>
              </div>

              {/* Results badge (only shown in results stage) */}
              {isResultsStage && (
                <div className="flex items-center justify-between gap-2 text-xs font-black uppercase">
                  <span
                    className={`px-2 py-0.5 rounded-sm border border-[#3D2314] ${
                      entry.isWinner
                        ? 'bg-[#D97732] text-[#FFE8D1]'
                        : 'bg-[#FFE8D1] text-[#3D2314]'
                    }`}
                  >
                    {entry.isWinner
                      ? votingSummary?.isTie
                        ? 'Tied #1'
                        : 'Winner'
                      : `#${idx + 1}`}
                  </span>
                  <span className="font-mono text-[#3D2314]">
                    {entry.voteCount ?? 0}{' '}
                    {(entry.voteCount ?? 0) === 1 ? 'vote' : 'votes'}
                  </span>
                </div>
              )}

              {/* Completed Composition Preview framed in player's assigned color */}
              <button
                type="button"
                onClick={() => setSelectedIndex(idx)}
                aria-label={`View ${entry.displayName}'s completed layout full screen`}
                className="w-full min-h-[180px] bg-[#FFE8D1] border-[5px] ring-1 ring-[#3D2314]/40 rounded-[2px] p-1 cursor-pointer transition-transform hover:scale-[1.01] flex items-center justify-center overflow-hidden"
                style={{ borderColor: color?.hex ?? '#3D2314' }}
              >
                {failedImages[entry.id] ? (
                  <span className="text-xs font-mono text-[#6B4E31] px-3 py-6 text-center">
                    Preview unavailable — tap Save to download.
                  </span>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={entry.imageDataUrl}
                    alt={`${entry.displayName}'s Color Hunt entry (${color?.name ?? 'color'})`}
                    onError={() =>
                      setFailedImages((prev) =>
                        prev[entry.id] ? prev : { ...prev, [entry.id]: true }
                      )
                    }
                    className="w-full h-auto max-h-[360px] object-contain block"
                  />
                )}
              </button>

              {/* Voting Control */}
              {isVotingStage && (
                <button
                  type="button"
                  disabled={isSelf || viewerHasVoted || isVoting}
                  onClick={() => setConfirmVoteTarget(entry)}
                  className={`w-full min-h-[42px] px-3 py-2 border-2 border-[#3D2314] rounded-sm text-xs font-black uppercase tracking-wider cursor-pointer disabled:cursor-not-allowed transition-colors ${
                    isMyVote
                      ? 'bg-[#16A34A] text-white'
                      : isSelf || viewerHasVoted
                      ? 'bg-[#E2D2B8] text-[#6B4E31] opacity-60'
                      : 'bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1]'
                  }`}
                >
                  {isMyVote
                    ? 'Voted ✓'
                    : isSelf
                    ? 'Your Layout'
                    : viewerHasVoted
                    ? 'Vote Locked'
                    : `Vote for ${entry.displayName}`}
                </button>
              )}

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
                  disabled={downloadingId === entry.id}
                  onClick={() => void handleDownload(entry)}
                  className="min-h-[38px] px-3 py-1.5 bg-[#FFE8D1] text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-[11px] font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {downloadingId === entry.id ? 'Saving...' : 'Save'}
                </button>
              </div>
            </article>
          );
        })}
        </div>
      )}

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

      {/* Vote Confirmation Modal */}
      {confirmVoteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm your vote"
          className="fixed inset-0 z-50 bg-[#2D1B11]/85 p-4 flex items-center justify-center"
          onClick={() => !isVoting && setConfirmVoteTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[8px_8px_0_0_#D97732] p-5 text-center flex flex-col gap-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              className="text-xl font-black uppercase text-[#3D2314]"
              style={{ fontFamily: 'ui-serif, Georgia, serif' }}
            >
              Confirm Your Vote
            </h3>
            <p className="text-sm text-[#6B4E31] font-serif italic">
              Vote for <strong className="text-[#3D2314]">{confirmVoteTarget.displayName}</strong>? Votes are final once submitted.
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isVoting}
                onClick={() => setConfirmVoteTarget(null)}
                className="min-h-[44px] bg-[#FFE8D1] text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-xs font-black uppercase cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isVoting}
                onClick={() => void handleConfirmVote()}
                className="min-h-[44px] bg-[#16A34A] text-white border-2 border-[#3D2314] rounded-sm text-xs font-black uppercase cursor-pointer disabled:opacity-50"
              >
                {isVoting ? 'Voting...' : 'Confirm Vote'}
              </button>
            </div>
          </div>
        </div>
      )}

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

            <div
              className="flex-1 min-h-0 bg-[#FFE8D1] border-[6px] ring-1 ring-[#3D2314]/40 p-2 flex items-center justify-center overflow-auto"
              style={{ borderColor: activeColor?.hex ?? '#3D2314' }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeEntry.imageDataUrl}
                alt={`${activeEntry.displayName}'s completed Color Hunt layout`}
                className="max-w-full max-h-[65dvh] w-auto h-auto object-contain block"
              />
            </div>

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
                disabled={downloadingId === activeEntry.id}
                onClick={() => void handleDownload(activeEntry)}
                className="min-h-[42px] px-4 bg-[#D97732] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm text-xs font-black uppercase cursor-pointer disabled:opacity-50"
              >
                {downloadingId === activeEntry.id ? 'Saving...' : 'Save Image'}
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
