"use client";

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import InterfaceModeToggle from '@/components/InterfaceModeToggle';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';
import ColorHuntCapture from '@/components/ColorHuntCapture';
import ColorHuntGallery from '@/components/ColorHuntGallery';
import RoomQrCard from '@/components/RoomQrCard';
import { getLayoutById } from '@/lib/layouts';
import {
  type GameRoomPublic,
  HUNT_COLORS,
  type JoinValidationResponse,
} from '@/lib/colorHunt/types';
import {
  clearRoomSession,
  readRoomSession,
  type RoomSession,
  saveRoomSession,
} from '@/lib/colorHunt/session';

const LOBBY_POLL_INTERVAL_MS = 2500;

function getColorInfo(colorId: string | null) {
  if (!colorId) return null;
  return HUNT_COLORS.find((c) => c.id === colorId) ?? null;
}

export default function ColorHuntRoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = (params?.code ?? '').toUpperCase();
  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  const [room, setRoom] = useState<GameRoomPublic | null>(null);
  const [session, setSession] = useState<RoomSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stopPolling, setStopPolling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);

  // Guest join form state
  const [joinName, setJoinName] = useState('');
  const [joinColorId, setJoinColorId] = useState<string>('');

  // Local name editor state for joined players
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');

  const fetchRoom = useCallback(async () => {
    if (!code) return;
    try {
      const saved = readRoomSession(code);
      const res = await fetch(
        `/api/color-hunt/rooms/${encodeURIComponent(code)}`,
        { cache: 'no-store' }
      );
      const data = (await res.json().catch(() => ({}))) as Partial<JoinValidationResponse>;
      if (!res.ok || !data.valid || !data.room) {
        setError(data.error || 'Room not found.');
        setRoom(null);
        // Stop polling immediately on permanent errors (404/410/400/403 or DB permission error)
        if (
          res.status === 404 ||
          res.status === 410 ||
          res.status === 400 ||
          res.status === 403 ||
          (data.code as string | undefined) === 'ROOM_PERMISSION_ERROR'
        ) {
          setStopPolling(true);
        }
      } else {
        setError(null);
        setStopPolling(data.room.status === 'closed');
        setRoom(data.room);
        if (
          saved &&
          data.room.status !== 'closed' &&
          !data.room.players.some((p) => p.id === saved.playerId)
        ) {
          clearRoomSession(data.room.roomCode);
          setSession(null);
          setActionError('You are no longer in this room.');
        } else {
          setSession(saved);
        }
      }
    } catch {
      setError('Connection unavailable. Please refresh to try again.');
    } finally {
      setIsLoading(false);
    }
  }, [code]);

  // Initial load + polling lobby state (stops on permanent 404/410/closed)
  // Also refreshes immediately when tab becomes visible or network reconnects.
  useEffect(() => {
    if (!code || stopPolling || room?.status === 'closed') return;
    const initial = setTimeout(() => {
      void fetchRoom();
    }, 0);
    const id = setInterval(() => {
      void fetchRoom();
    }, LOBBY_POLL_INTERVAL_MS);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchRoom();
      }
    };
    const handleOnline = () => {
      void fetchRoom();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      clearTimeout(initial);
      clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [code, stopPolling, room?.status, fetchRoom]);

  const currentPlayer =
    room && session
      ? room.players.find((p) => p.id === session.playerId) ?? null
      : null;

  const layout = room ? getLayoutById(room.layoutId) : null;
  const inviteUrl = (() => {
    if (typeof window === 'undefined' || !room) return '';
    let base = window.location.origin;
    if (base.includes('localhost') || base.includes('127.0.0.1')) {
      base = 'https://kuwadro.vercel.app';
    }
    return `${base}/color-hunt/join?code=${encodeURIComponent(room.roomCode)}`;
  })();

  const takenColors = new Set(
    (room?.players ?? [])
      .filter((p) => p.id !== currentPlayer?.id && p.assignedColor !== null)
      .map((p) => p.assignedColor as string)
  );

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room) return;
    setActionError(null);
    setIsBusy(true);
    try {
      const res = await fetch(
        `/api/color-hunt/rooms/${encodeURIComponent(room.roomCode)}/join`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: joinName,
            colorId:
              room.colorAssignmentMode === 'manual' && joinColorId
                ? joinColorId
                : undefined,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        room?: GameRoomPublic;
        playerId?: string;
        playerToken?: string;
        error?: string;
      };
      if (!res.ok || !data.room || !data.playerId || !data.playerToken) {
        setActionError(data.error || 'Could not join room.');
        return;
      }
      const nextSession: RoomSession = {
        roomCode: data.room.roomCode,
        playerId: data.playerId,
        token: data.playerToken,
        isHost: false,
      };
      saveRoomSession(nextSession);
      setSession(nextSession);
      setRoom(data.room);
      setJoinName('');
      setJoinColorId('');
    } catch {
      setActionError('Connection unavailable. Please try again.');
    } finally {
      setIsBusy(false);
    }
  };

  const updatePlayer = async (payload: {
    displayName?: string;
    colorId?: string;
    isReady?: boolean;
  }) => {
    if (!room || !session) return;
    setActionError(null);
    setIsBusy(true);
    try {
      const res = await fetch(
        `/api/color-hunt/rooms/${encodeURIComponent(room.roomCode)}/player`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify(payload),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        room?: GameRoomPublic;
        error?: string;
      };
      if (!res.ok || !data.room) {
        setActionError(data.error || 'Could not update your settings.');
        return;
      }
      setRoom(data.room);
      setEditingName(false);
    } catch {
      setActionError('Connection unavailable. Please try again.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!room || !session) return;
    setActionError(null);
    setIsBusy(true);
    try {
      await fetch(
        `/api/color-hunt/rooms/${encodeURIComponent(room.roomCode)}/player`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${session.token}` },
        }
      );
      clearRoomSession(room.roomCode);
      setSession(null);
      router.push('/color-hunt');
    } catch {
      setActionError('Could not leave room. Please try again.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleHostAction = async (
    action: 'start' | 'remove' | 'close' | 'start_voting',
    targetPlayerId?: string
  ) => {
    if (!room || !session?.isHost) return;
    setActionError(null);
    setIsBusy(true);
    try {
      const res = await fetch(
        `/api/color-hunt/rooms/${encodeURIComponent(room.roomCode)}/host`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify({ action, targetPlayerId }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        room?: GameRoomPublic;
        error?: string;
      };
      if (!res.ok || !data.room) {
        setActionError(data.error || 'Action failed.');
        return;
      }
      setRoom(data.room);
    } catch {
      setActionError('Connection unavailable. Please try again.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRoomUpdate = useCallback((updated: GameRoomPublic) => {
    setRoom(updated);
  }, []);

  const handleStartVotingAction = useCallback(() => {
    void handleHostAction('start_voting');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.roomCode, session?.isHost, session?.token]);

  const handleCloseRoomAction = useCallback(() => {
    void handleHostAction('close');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.roomCode, session?.isHost, session?.token]);

  const canHostStart = Boolean(
    room &&
      room.players.length >= 2 &&
      room.players.every((p) => p.isReady && Boolean(p.assignedColor))
  );

  const playerColor = getColorInfo(currentPlayer?.assignedColor ?? null);

  return (
    <main className="min-h-dvh bg-[#EFE6D5] flex flex-col items-center kuwadro-page font-sans text-[#3D2314] relative overflow-x-clip">
      <div className="fixed inset-0 kuwadro-bg z-0 pointer-events-none" aria-hidden="true" />
      <div className="fixed inset-0 kuwadro-noise z-0 pointer-events-none" aria-hidden="true" />

      <header
        className={`relative z-30 w-full mx-auto mb-4 sm:mb-6 ${
          isMobileMode ? 'max-w-md' : 'max-w-4xl'
        }`}
      >
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:gap-4">
          <Link
            href="/color-hunt"
            aria-label="Back to Color Hunt"
            className="min-h-[38px] min-w-[38px] sm:min-h-[40px] text-[#FFE8D1] bg-[#8B4513] font-bold border-2 border-[#3D2314] px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm hover:translate-x-[1px] hover:translate-y-[1px] shadow-[3px_3px_0_0_#3D2314] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all inline-flex gap-1.5 items-center justify-center rounded-sm whitespace-nowrap shrink-0"
          >
            <span aria-hidden="true" className="text-sm sm:text-base leading-none">←</span>
            {!isMobileMode && <span className="hidden sm:inline">Color Hunt</span>}
          </Link>

          <h1
            className="text-[clamp(1.15rem,4.5vw,2rem)] font-black text-[#3D2314] tracking-tight uppercase drop-shadow-sm text-center leading-tight truncate font-mono"
          >
            {room ? room.roomCode : 'Color Hunt'}
          </h1>

          <InterfaceModeToggle />
        </div>
      </header>

      <section
        className={`relative z-10 flex-1 w-full pb-8 ${
          isMobileMode
            ? 'max-w-md'
            : room &&
              (room.status === 'comparison' ||
                room.status === 'voting' ||
                room.status === 'results')
            ? 'max-w-5xl'
            : 'max-w-3xl'
        }`}
      >
        {actionError && (
          <div
            role="alert"
            className="mb-4 bg-[#3D2314] text-[#FFE8D1] border-2 border-[#D97732] px-4 py-2.5 rounded-sm text-xs sm:text-sm flex items-center justify-between gap-3"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error"
              className="font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm p-8 text-center font-bold">
            Loading lobby...
          </div>
        ) : error || !room ? (
          <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#D97732] p-6 sm:p-8 text-center flex flex-col items-center gap-4">
            <h2 className="text-xl font-black uppercase">Cannot Access Room</h2>
            <p className="text-sm text-[#FFE8D1]/80">{error || 'Room unavailable.'}</p>
            <Link
              href="/color-hunt/join"
              className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 bg-[#D97732] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-xs font-black uppercase tracking-wider"
            >
              Try Another Code
            </Link>
          </div>
        ) : room.status === 'closed' ? (
          <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#D97732] p-6 sm:p-8 text-center flex flex-col items-center gap-4">
            <h2 className="text-xl font-black uppercase">Room Closed</h2>
            <p className="text-sm text-[#FFE8D1]/80">
              This Color Hunt room has been closed by the host.
            </p>
            <Link
              href="/color-hunt"
              className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 bg-[#D97732] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-xs font-black uppercase tracking-wider"
            >
              Back to Color Hunt
            </Link>
          </div>
        ) : room.status === 'comparison' ||
          room.status === 'voting' ||
          room.status === 'results' ? (
          /* ───── COMPARISON / VOTING / RESULTS GALLERY ───── */
          session && layout ? (
            <ColorHuntGallery
              roomCode={room.roomCode}
              sessionToken={session.token}
              currentPlayerId={currentPlayer?.id ?? session.playerId}
              layoutName={layout.name}
              roomStatus={room.status}
              votingEnabled={room.votingEnabled}
              isHost={session.isHost}
              onStartVoting={handleStartVotingAction}
              onRoomUpdate={handleRoomUpdate}
              onCloseRoom={handleCloseRoomAction}
            />
          ) : (
            <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[8px_8px_0_0_#D97732] p-6 sm:p-8 text-center flex flex-col items-center gap-3">
              <h2 className="text-xl font-black uppercase">Private Gallery</h2>
              <p className="text-xs sm:text-sm text-[#FFE8D1]/80 font-serif italic max-w-md">
                Only players who participated in this Color Hunt room can view the comparison gallery.
              </p>
              <Link
                href="/color-hunt"
                className="min-h-[44px] inline-flex items-center justify-center px-5 py-2.5 bg-[#D97732] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-xs font-black uppercase tracking-wider"
              >
                Back to Color Hunt
              </Link>
            </div>
          )
        ) : room.status === 'in_game' ? (
          /* ───── ACTIVE GAME: WAITING ROOM OR CAPTURE (CH.4 / CH.5) ───── */
          currentPlayer && session && layout ? (
            currentPlayer.hasSubmitted ? (
              <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[8px_8px_0_0_#D97732] p-5 sm:p-7 flex flex-col items-center text-center gap-4">
                <span className="inline-block px-3 py-1 text-[10px] font-black uppercase tracking-[0.2em] bg-[#16A34A] border border-[#FFE8D1] rounded-sm">
                  Entry Submitted &amp; Locked
                </span>
                <h2
                  className="text-xl sm:text-2xl font-black uppercase"
                  style={{ fontFamily: 'ui-serif, Georgia, serif' }}
                >
                  Your Color Hunt entry is complete!
                </h2>
                <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#2D1B11] border border-[#FFE8D1]/30 rounded-sm text-xs sm:text-sm">
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-[#FFE8D1]"
                    style={{ backgroundColor: playerColor?.hex ?? '#D97732' }}
                  />
                  <span className="font-black">{currentPlayer.displayName}</span>
                  <span className="text-[#FFE8D1]/60">· {playerColor?.name}</span>
                </div>

                {/* Live progress of all players (never exposes unfinished photos) */}
                <div className="w-full max-w-md bg-[#E2D2B8] text-[#3D2314] border-2 border-[#3D2314] rounded-sm p-4 text-left">
                  <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-[#8B4513] mb-2.5">
                    Room Progress (Live)
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {room.players.map((p) => {
                      const pColor = getColorInfo(p.assignedColor);
                      return (
                        <li
                          key={p.id}
                          className="flex items-center justify-between gap-2 bg-[#FFE8D1] border border-[#3D2314]/30 rounded-sm px-3 py-2 text-xs sm:text-sm"
                        >
                          <span className="inline-flex items-center gap-2 font-black truncate">
                            <span
                              className="w-3 h-3 rounded-full border border-[#3D2314] shrink-0"
                              style={{ backgroundColor: pColor?.hex ?? '#E2D2B8' }}
                            />
                            {p.displayName}
                          </span>
                          <span
                            className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-sm ${
                              p.hasSubmitted
                                ? 'bg-[#16A34A] text-white'
                                : 'bg-[#3D2314]/10 text-[#6B4E31]'
                            }`}
                          >
                            {p.hasSubmitted
                              ? 'Completed'
                              : `${p.captureProgress} / ${layout.count}`}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <p className="text-xs text-[#FFE8D1]/70 font-serif italic">
                  Waiting for everyone else to finish before opening the comparison gallery.
                </p>
              </div>
            ) : (
              <ColorHuntCapture
                roomCode={room.roomCode}
                sessionToken={session.token}
                layout={layout}
                player={currentPlayer}
                color={playerColor}
                onProgressChange={(nextProgress) => {
                  void fetch(
                    `/api/color-hunt/rooms/${encodeURIComponent(room.roomCode)}/player`,
                    {
                      method: 'PATCH',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${session.token}`,
                      },
                      body: JSON.stringify({ captureProgress: nextProgress }),
                    }
                  );
                }}
                onSubmitted={(updatedRoom) => {
                  setRoom(updatedRoom);
                }}
              />
            )
          ) : (
            <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[8px_8px_0_0_#D97732] p-6 sm:p-8 text-center">
              <h2 className="text-xl font-black uppercase mb-2">Game Already In Progress</h2>
              <p className="text-sm text-[#FFE8D1]/80">
                This Color Hunt room has already started and is locked to current players.
              </p>
            </div>
          )
        ) : (
          /* ───── ACTIVE LOBBY ───── */
          <div className="flex flex-col gap-4">
            {/* Room Code & Invite Card */}
            <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#D97732] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#D97732] block">
                    {session?.isHost ? 'Host Lobby' : 'Room Lobby'}
                  </span>
                  <div className="font-mono text-2xl sm:text-3xl font-black tracking-[0.18em]">
                    {room.roomCode}
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="px-2.5 py-1 bg-[#2D1B11] border border-[#FFE8D1]/25 rounded-sm">
                    {room.playerCount} / {room.maxPlayers} Players
                  </span>
                  <span className="px-2.5 py-1 bg-[#D97732] border border-[#FFE8D1] rounded-sm font-bold">
                    {layout?.name} ({layout?.count})
                  </span>
                </div>
              </div>

              {/* QR Code, Copy Link, Share Link, Save QR */}
              <RoomQrCard roomCode={room.roomCode} inviteUrl={inviteUrl} />
            </div>

            {/* Unjoined Guest Registration Form */}
            {!currentPlayer && (
              <form
                onSubmit={handleJoinSubmit}
                className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] p-4 sm:p-5 flex flex-col gap-3.5"
              >
                <h2 className="text-sm font-black uppercase tracking-[0.16em] text-[#3D2314]">
                  Join This Room
                </h2>
                <input
                  type="text"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  maxLength={24}
                  placeholder="Enter your display name"
                  required
                  className="w-full min-h-[44px] px-3 py-2 bg-[#FFE8D1] text-[#3D2314] border-2 border-[#3D2314] rounded-sm text-sm font-bold"
                />

                {room.colorAssignmentMode === 'manual' && (
                  <div>
                    <p className="text-[11px] font-bold uppercase text-[#6B4E31] mb-1.5">
                      Pick Your Color
                    </p>
                    <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                      {HUNT_COLORS.map((color) => {
                        const disabled =
                          !room.allowDuplicateColors &&
                          takenColors.has(color.id);
                        const selected = joinColorId === color.id;
                        return (
                          <button
                            key={color.id}
                            type="button"
                            disabled={disabled}
                            aria-label={`Select ${color.name}${disabled ? ' (taken)' : ''}`}
                            aria-pressed={selected}
                            onClick={() => setJoinColorId(color.id)}
                            className={`h-9 rounded-sm border-2 transition-transform cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed ${
                              selected
                                ? 'border-[#3D2314] scale-110 ring-2 ring-[#D97732]'
                                : 'border-[#3D2314]/50'
                            }`}
                            style={{ backgroundColor: color.hex }}
                            title={color.name}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full min-h-[46px] bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm font-black text-xs sm:text-sm uppercase tracking-widest shadow-[3px_3px_0_0_#3D2314] cursor-pointer disabled:opacity-50"
                >
                  {isBusy ? 'Joining...' : 'Join Lobby'}
                </button>
              </form>
            )}

            {/* Player List */}
            <div className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-xs font-black uppercase tracking-[0.2em] text-[#8B4513]">
                  Players ({room.playerCount}/{room.maxPlayers})
                </h2>
                <span className="text-[10px] font-mono uppercase text-[#6B4E31]">
                  {room.colorAssignmentMode} colors
                  {room.allowDuplicateColors ? ' · dupes OK' : ' · unique'}
                </span>
              </div>

              <ul className="flex flex-col gap-2">
                {room.players.map((player) => {
                  const color = getColorInfo(player.assignedColor);
                  const isMe = player.id === currentPlayer?.id;
                  return (
                    <li
                      key={player.id}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-sm border-2 ${
                        isMe
                          ? 'bg-[#FFE8D1] border-[#D97732]'
                          : 'bg-[#FFE8D1]/80 border-[#3D2314]/30'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-5 h-5 rounded-full border-2 border-[#3D2314] shrink-0"
                          style={{
                            backgroundColor: color?.hex ?? '#E2D2B8',
                          }}
                          title={color?.name ?? 'No color yet'}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-sm text-[#3D2314] truncate">
                              {player.displayName}
                              {isMe ? ' (You)' : ''}
                            </span>
                            {player.isHost && (
                              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 bg-[#3D2314] text-[#FFE8D1] rounded-sm">
                                Host
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-mono text-[#6B4E31] uppercase">
                            {color?.name ?? 'Pick a color'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-sm border ${
                            player.isReady
                              ? 'bg-[#16A34A] text-white border-[#3D2314]'
                              : 'bg-[#E2D2B8] text-[#6B4E31] border-[#3D2314]/30'
                          }`}
                        >
                          {player.isReady ? 'Ready' : 'Waiting'}
                        </span>

                        {session?.isHost && !player.isHost && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleHostAction('remove', player.id)}
                            aria-label={`Remove ${player.displayName}`}
                            className="min-h-[30px] px-2 text-[10px] font-black uppercase bg-[#3D2314] text-[#FFE8D1] rounded-sm cursor-pointer hover:bg-[#DC2626] disabled:opacity-50"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Joined Player Controls */}
            {currentPlayer && (
              <div className="bg-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] p-4 sm:p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-black uppercase tracking-[0.18em] text-[#8B4513]">
                    Your Settings
                  </span>
                  {editingName ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        maxLength={24}
                        className="min-h-[34px] px-2 bg-white border-2 border-[#3D2314] rounded-sm text-xs font-bold"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => updatePlayer({ displayName: draftName })}
                        className="min-h-[34px] px-2.5 bg-[#D97732] text-[#FFE8D1] border-2 border-[#3D2314] rounded-sm text-[10px] font-black uppercase cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingName(false)}
                        className="min-h-[34px] px-2 text-[10px] font-bold uppercase cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftName(currentPlayer.displayName);
                        setEditingName(true);
                      }}
                      className="text-[11px] font-bold underline text-[#8B4513] cursor-pointer"
                    >
                      Change Name
                    </button>
                  )}
                </div>

                {/* Manual Color Picker */}
                {room.colorAssignmentMode === 'manual' && (
                  <div>
                    <p className="text-[10px] font-black uppercase text-[#6B4E31] mb-1.5">
                      Your Color
                    </p>
                    <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                      {HUNT_COLORS.map((color) => {
                        const disabled =
                          !room.allowDuplicateColors &&
                          takenColors.has(color.id);
                        const selected = currentPlayer.assignedColor === color.id;
                        return (
                          <button
                            key={color.id}
                            type="button"
                            disabled={disabled || isBusy}
                            aria-label={`Choose ${color.name}${disabled ? ' (taken)' : ''}`}
                            aria-pressed={selected}
                            onClick={() => updatePlayer({ colorId: color.id })}
                            className={`h-9 rounded-sm border-2 transition-transform cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed ${
                              selected
                                ? 'border-[#3D2314] scale-110 ring-2 ring-[#D97732]'
                                : 'border-[#3D2314]/50'
                            }`}
                            style={{ backgroundColor: color.hex }}
                            title={color.name}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Ready & Leave */}
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    disabled={isBusy || (!currentPlayer.isReady && !currentPlayer.assignedColor)}
                    onClick={() =>
                      updatePlayer({ isReady: !currentPlayer.isReady })
                    }
                    className={`flex-1 min-h-[46px] border-2 border-[#3D2314] rounded-sm font-black text-xs sm:text-sm uppercase tracking-wider cursor-pointer disabled:opacity-50 ${
                      currentPlayer.isReady
                        ? 'bg-[#16A34A] text-white shadow-[3px_3px_0_0_#3D2314]'
                        : 'bg-[#D97732] text-[#FFE8D1] shadow-[3px_3px_0_0_#3D2314]'
                    }`}
                  >
                    {currentPlayer.isReady ? 'Ready ✓ (Click to Unready)' : 'Mark Ready'}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleLeave}
                    className="min-h-[46px] px-5 bg-[#E2D2B8] text-[#3D2314] border-2 border-[#3D2314] rounded-sm font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    Leave Room
                  </button>
                </div>

                {/* Host-Only Controls */}
                {session?.isHost && (
                  <div className="pt-3 border-t-2 border-[#3D2314]/20 flex flex-col gap-2">
                    <span className="text-[10px] font-black uppercase tracking-[0.18em] text-[#8B4513]">
                      Host Controls
                    </span>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <button
                        type="button"
                        disabled={isBusy || !canHostStart}
                        onClick={() => handleHostAction('start')}
                        className="flex-1 min-h-[48px] bg-[#3D2314] text-[#FFE8D1] border-2 border-[#D97732] rounded-sm font-black text-xs sm:text-sm uppercase tracking-widest shadow-[3px_3px_0_0_#D97732] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        Start Game
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleHostAction('close')}
                        className="min-h-[48px] px-5 bg-[#DC2626] text-white border-2 border-[#3D2314] rounded-sm font-bold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50"
                      >
                        Close Room
                      </button>
                    </div>
                    {!canHostStart && (
                      <p className="text-[11px] text-[#6B4E31] font-serif italic">
                        {room.players.length < 2
                          ? 'Need at least 2 players to start.'
                          : 'Waiting for every player to pick a color and mark Ready.'}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
