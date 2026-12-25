"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import InterfaceModeToggle from '@/components/InterfaceModeToggle';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';
import {
  isValidRoomCodeFormat,
  type JoinValidationResponse,
  normalizeRoomCode,
} from '@/lib/colorHunt/types';

function JoinGameContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  const initialCode = normalizeRoomCode(searchParams.get('code') ?? '');
  const [roomCode, setRoomCode] = useState(initialCode);
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isConnectionError, setIsConnectionError] = useState(false);
  const didAutoCheckRef = useRef(false);

  const validateAndEnter = useCallback(
    async (rawCode: string) => {
      setError(null);
      setIsConnectionError(false);

      const normalized = normalizeRoomCode(rawCode);
      if (!normalized) {
        setError('Please enter a room code (for example, KWD-4827).');
        return;
      }

      if (!isValidRoomCodeFormat(normalized)) {
        setError('Invalid room code format. Example: KWD-4827.');
        return;
      }

      setIsChecking(true);
      try {
        const res = await fetch(
          `/api/color-hunt/rooms/${encodeURIComponent(normalized)}?join=1`,
          { cache: 'no-store' }
        );
        const data = (await res.json().catch(() => ({}))) as Partial<JoinValidationResponse>;

        if (!res.ok || !data.valid || !data.room) {
          setError(data.error || 'Unable to join that room.');
          return;
        }

        // Valid room — redirect to room page for guest registration (no manual typing needed)
        router.push(`/color-hunt/room/${data.room.roomCode}`);
      } catch (err) {
        console.error('Join room lookup error:', err);
        setIsConnectionError(true);
        setError('Connection unavailable. Please check your internet and retry.');
      } finally {
        setIsChecking(false);
      }
    },
    [router]
  );

  // Auto-validate room code when opened from a scanned QR code or invite link
  useEffect(() => {
    if (!initialCode || didAutoCheckRef.current) return;
    didAutoCheckRef.current = true;
    const t = setTimeout(() => {
      void validateAndEnter(initialCode);
    }, 0);
    return () => clearTimeout(t);
  }, [initialCode, validateAndEnter]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    await validateAndEnter(roomCode);
  };

  return (
    <main className="min-h-dvh bg-[#EFE6D5] flex flex-col items-center kuwadro-page font-sans text-[#3D2314] relative overflow-x-clip">
      <div className="fixed inset-0 kuwadro-bg z-0 pointer-events-none" aria-hidden="true" />
      <div className="fixed inset-0 kuwadro-noise z-0 pointer-events-none" aria-hidden="true" />

      <header
        className={`relative z-30 w-full mx-auto mb-6 ${
          isMobileMode ? 'max-w-md' : 'max-w-3xl'
        }`}
      >
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:gap-4">
          <Link
            href="/color-hunt"
            aria-label="Back to Color Hunt"
            className="min-h-[38px] min-w-[38px] sm:min-h-[40px] text-[#FFE8D1] bg-[#8B4513] font-bold border-2 border-[#3D2314] px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm hover:translate-x-[1px] hover:translate-y-[1px] shadow-[3px_3px_0_0_#3D2314] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all inline-flex gap-1.5 items-center justify-center rounded-sm whitespace-nowrap shrink-0"
          >
            <span aria-hidden="true" className="text-sm sm:text-base leading-none">←</span>
            {!isMobileMode && <span className="hidden sm:inline">Back</span>}
          </Link>

          <h1
            className="text-[clamp(1.2rem,4.8vw,2.25rem)] font-black text-[#3D2314] tracking-tight uppercase drop-shadow-sm text-center leading-tight truncate"
            style={{ fontFamily: "ui-serif, Georgia, serif" }}
          >
            Join Game
          </h1>

          <InterfaceModeToggle />
        </div>
        <p className="mt-1.5 text-[#6B4E31] font-serif italic text-xs sm:text-sm text-center">
          Enter a room code or scan a QR invite to join without an account
        </p>
      </header>

      <section className="relative z-10 flex-1 w-full max-w-md flex flex-col items-center justify-start sm:justify-center pb-8">
        <form
          onSubmit={handleJoin}
          className="w-full bg-[#3D2314] border-4 border-[#3D2314] rounded-sm shadow-[8px_8px_0_0_#D97732] p-5 sm:p-7 flex flex-col gap-4 text-[#FFE8D1]"
        >
          {error && (
            <div
              role="alert"
              className="bg-[#2D1B11] text-[#FFE8D1] border-2 border-[#D97732] px-3.5 py-2.5 rounded-sm text-xs sm:text-sm flex flex-col gap-2"
            >
              <span>{error}</span>
              {isConnectionError && (
                <button
                  type="button"
                  onClick={() => void validateAndEnter(roomCode)}
                  className="self-start min-h-[34px] px-3 py-1 bg-[#D97732] text-[#FFE8D1] rounded-sm text-[11px] font-black uppercase tracking-wider cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="room-code"
              className="text-xs font-black uppercase tracking-[0.18em] text-[#FFE8D1]/85"
            >
              Room Code
            </label>
            <input
              id="room-code"
              type="text"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              maxLength={8}
              placeholder="KWD-4827"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              required
              className="w-full min-h-[52px] px-4 py-2 bg-[#FFE8D1] text-[#3D2314] placeholder:text-[#6B4E31]/50 border-2 border-[#D97732] rounded-sm text-center font-mono text-xl sm:text-2xl font-black tracking-[0.2em] uppercase focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#FFE8D1]"
            />
          </div>

          <button
            type="submit"
            disabled={isChecking}
            className="w-full min-h-[50px] bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm font-black text-sm sm:text-base uppercase tracking-widest shadow-[4px_4px_0_0_#FFE8D1] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#FFE8D1] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isChecking ? 'Checking Room...' : 'Validate & Enter Room'}
          </button>

          <p className="text-[11px] text-[#FFE8D1]/70 text-center font-serif italic pt-1">
            Scanned QR codes validate and open player registration automatically.
          </p>
        </form>
      </section>
    </main>
  );
}

export default function ColorHuntJoinPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#EFE6D5] flex items-center justify-center text-[#3D2314] font-bold px-4">
          Loading...
        </div>
      }
    >
      <JoinGameContent />
    </Suspense>
  );
}
