"use client";

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import InterfaceModeToggle from '@/components/InterfaceModeToggle';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';
import { LAYOUTS, type LayoutId } from '@/lib/layouts';
import {
  type ColorAssignmentMode,
  type CreateRoomResponse,
  DEFAULT_MAX_PLAYERS,
  HUNT_COLORS,
  MAX_MAX_PLAYERS,
  MIN_MAX_PLAYERS,
} from '@/lib/colorHunt/types';
import { saveRoomSession } from '@/lib/colorHunt/session';

const AVAILABLE_LAYOUTS = LAYOUTS.filter((l) => !l.locked);

export default function ColorHuntCreatePage() {
  const router = useRouter();
  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  const [hostName, setHostName] = useState('');
  const [layoutId, setLayoutId] = useState<LayoutId>('4-picture');
  const [maxPlayers, setMaxPlayers] = useState<number>(DEFAULT_MAX_PLAYERS);
  const [colorMode, setColorMode] = useState<ColorAssignmentMode>('random');
  const [allowDuplicateColors, setAllowDuplicateColors] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const exceedsUniqueColors =
    !allowDuplicateColors && maxPlayers > HUNT_COLORS.length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = hostName.trim();
    if (trimmedName.length < 2) {
      setError('Please enter a display name with at least 2 characters.');
      return;
    }

    if (exceedsUniqueColors) {
      setError(
        `Only ${HUNT_COLORS.length} unique colors are available. Enable duplicate colors or lower max players.`
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/color-hunt/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostName: trimmedName,
          layoutId,
          maxPlayers,
          colorAssignmentMode: colorMode,
          allowDuplicateColors,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as Partial<
        CreateRoomResponse & { error?: string }
      >;

      if (!res.ok || !data.room || !data.hostPlayerId || !data.hostToken) {
        throw new Error(data.error || 'Unable to create room. Please try again.');
      }

      saveRoomSession({
        roomCode: data.room.roomCode,
        playerId: data.hostPlayerId,
        token: data.hostToken,
        isHost: true,
      });

      router.push(data.invitePath || `/color-hunt/room/${data.room.roomCode}`);
    } catch (err: unknown) {
      console.error('Create room error:', err);
      setError(
        err instanceof Error
          ? err.message
          : 'Connection unavailable. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-dvh bg-[#EFE6D5] flex flex-col items-center kuwadro-page font-sans text-[#3D2314] relative overflow-x-clip">
      <div className="fixed inset-0 kuwadro-bg z-0 pointer-events-none" aria-hidden="true" />
      <div className="fixed inset-0 kuwadro-noise z-0 pointer-events-none" aria-hidden="true" />

      <header
        className={`relative z-30 w-full mx-auto mb-5 sm:mb-7 ${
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
            Create Game
          </h1>

          <InterfaceModeToggle />
        </div>
        <p className="mt-1.5 text-[#6B4E31] font-serif italic text-xs sm:text-sm text-center">
          Configure your private Color Hunt room
        </p>
      </header>

      <section
        className={`relative z-10 w-full pb-8 ${
          isMobileMode ? 'max-w-md' : 'max-w-2xl'
        }`}
      >
        <form
          onSubmit={handleSubmit}
          className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] sm:shadow-[8px_8px_0_0_#3D2314] p-4 sm:p-6 flex flex-col gap-5"
        >
          {error && (
            <div
              role="alert"
              className="bg-[#3D2314] text-[#FFE8D1] border-2 border-[#D97732] px-3.5 py-2.5 rounded-sm text-xs sm:text-sm font-medium"
            >
              {error}
            </div>
          )}

          {/* Host Display Name */}
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="host-name"
              className="text-xs font-black uppercase tracking-[0.16em] text-[#3D2314]"
            >
              Your Display Name (Host)
            </label>
            <input
              id="host-name"
              type="text"
              value={hostName}
              onChange={(e) => setHostName(e.target.value)}
              maxLength={24}
              placeholder="e.g., Alex"
              required
              className="w-full min-h-[44px] px-3 py-2 bg-[#FFE8D1] text-[#3D2314] placeholder:text-[#6B4E31]/55 border-2 border-[#3D2314] rounded-sm text-sm sm:text-base font-bold focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#D97732]"
            />
          </div>

          {/* Photo Layout Selection */}
          <fieldset className="flex flex-col gap-2">
            <legend className="text-xs font-black uppercase tracking-[0.16em] text-[#3D2314] mb-1">
              Photo Layout (Applies to All Players)
            </legend>
            <div
              className={`grid gap-2 sm:gap-2.5 ${
                isMobileMode ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
              }`}
            >
              {AVAILABLE_LAYOUTS.map((layout) => {
                const selected = layoutId === layout.id;
                return (
                  <button
                    key={layout.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setLayoutId(layout.id)}
                    className={`min-h-[48px] p-2.5 rounded-sm border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-1 ${
                      selected
                        ? 'bg-[#D97732] text-[#FFE8D1] border-[#3D2314] shadow-[3px_3px_0_0_#3D2314]'
                        : 'bg-[#FFE8D1] text-[#3D2314] border-[#3D2314]/50 hover:border-[#3D2314]'
                    }`}
                  >
                    <span className="text-xs sm:text-sm font-black uppercase tracking-wide leading-tight">
                      {layout.name}
                    </span>
                    <span
                      className={`text-[10px] font-mono uppercase ${
                        selected ? 'text-[#FFE8D1]/90' : 'text-[#6B4E31]'
                      }`}
                    >
                      {layout.count} {layout.count === 1 ? 'shot' : 'shots'}
                      {layout.type === 'strip'
                        ? layout.orientation === 'portrait'
                          ? ' · vert'
                          : ' · horiz'
                        : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Max Players */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="max-players"
                className="text-xs font-black uppercase tracking-[0.16em] text-[#3D2314]"
              >
                Maximum Players
              </label>
              <span className="px-2.5 py-0.5 bg-[#3D2314] text-[#FFE8D1] font-mono text-xs font-bold rounded-sm">
                {maxPlayers} players
              </span>
            </div>
            <input
              id="max-players"
              type="range"
              min={MIN_MAX_PLAYERS}
              max={MAX_MAX_PLAYERS}
              value={maxPlayers}
              onChange={(e) => setMaxPlayers(Number(e.target.value))}
              className="w-full accent-[#D97732] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-[#6B4E31]">
              <span>{MIN_MAX_PLAYERS}</span>
              <span>Host counts as a player</span>
              <span>{MAX_MAX_PLAYERS}</span>
            </div>
          </div>

          {/* Color Assignment Mode */}
          <fieldset className="flex flex-col gap-2">
            <legend className="text-xs font-black uppercase tracking-[0.16em] text-[#3D2314] mb-1">
              Color Assignment
            </legend>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  {
                    value: 'random',
                    title: 'Random',
                    desc: 'Auto-assign colors',
                  },
                  {
                    value: 'manual',
                    title: 'Manual',
                    desc: 'Players pick colors',
                  },
                ] as const
              ).map((option) => {
                const selected = colorMode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setColorMode(option.value)}
                    className={`min-h-[54px] p-3 rounded-sm border-2 text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-[#3D2314] text-[#FFE8D1] border-[#3D2314] shadow-[3px_3px_0_0_#D97732]'
                        : 'bg-[#FFE8D1] text-[#3D2314] border-[#3D2314]/50 hover:border-[#3D2314]'
                    }`}
                  >
                    <div className="text-xs sm:text-sm font-black uppercase tracking-wide">
                      {option.title}
                    </div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        selected ? 'text-[#FFE8D1]/75' : 'text-[#6B4E31]'
                      }`}
                    >
                      {option.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Duplicate Colors Toggle */}
          <label className="flex items-center justify-between gap-3 p-3 bg-[#FFE8D1] border-2 border-[#3D2314] rounded-sm cursor-pointer">
            <div className="flex flex-col">
              <span className="text-xs sm:text-sm font-black uppercase tracking-wide text-[#3D2314]">
                Allow Duplicate Colors
              </span>
              <span className="text-[11px] text-[#6B4E31]">
                {allowDuplicateColors
                  ? 'Multiple players may share the same color'
                  : `Each player gets a unique color (${HUNT_COLORS.length} available)`}
              </span>
            </div>
            <input
              type="checkbox"
              checked={allowDuplicateColors}
              onChange={(e) => setAllowDuplicateColors(e.target.checked)}
              className="w-5 h-5 accent-[#D97732] shrink-0 cursor-pointer"
            />
          </label>

          {/* Submit */}
          <button
            type="submit"
            disabled={isSubmitting || exceedsUniqueColors}
            className="w-full min-h-[50px] bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-[3px] border-[#3D2314] rounded-sm font-black text-sm sm:text-base uppercase tracking-widest shadow-[4px_4px_0_0_#3D2314] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSubmitting ? 'Creating Room...' : 'Create Private Room'}
          </button>
        </form>
      </section>
    </main>
  );
}
