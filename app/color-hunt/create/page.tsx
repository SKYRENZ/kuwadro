"use client";

import React, { useRef, useState } from 'react';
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

type WizardStep = 1 | 2 | 3;

const STEP_META: Record<WizardStep, { title: string; subtitle: string }> = {
  1: {
    title: "What's your name?",
    subtitle: 'Enter the name other players will see in the lobby.',
  },
  2: {
    title: 'Set up your game',
    subtitle: 'Pick a shared layout and maximum player count.',
  },
  3: {
    title: 'Choose your color rules',
    subtitle: 'Decide how colors are assigned to players.',
  },
};

export default function ColorHuntCreatePage() {
  const router = useRouter();
  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  const [step, setStep] = useState<WizardStep>(1);

  // Form state preserved across all 3 steps
  const [hostName, setHostName] = useState('');
  const [layoutId, setLayoutId] = useState<LayoutId>('4-picture');
  const [maxPlayers, setMaxPlayers] = useState<number>(DEFAULT_MAX_PLAYERS);
  const [colorMode, setColorMode] = useState<ColorAssignmentMode>('random');
  const [allowDuplicateColors, setAllowDuplicateColors] = useState(false);
  const [votingEnabled, setVotingEnabled] = useState(false);

  // Inline validation + submission state
  const [nameError, setNameError] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Continue and Create occupy the same slot. React can reuse that <button>
  // and flip it to type="submit" before the click finishes, which submits the
  // form as soon as Step 3 renders. Creation is armed only by that button's click.
  const createIntentRef = useRef(false);
  const submittingRef = useRef(false);
  const advancingRef = useRef(false);

  const exceedsUniqueColors =
    !allowDuplicateColors && maxPlayers > HUNT_COLORS.length;

  const validateStep1 = (): boolean => {
    const trimmed = hostName.trim();
    if (trimmed.length < 2) {
      setNameError('Display name must be at least 2 characters.');
      return false;
    }
    setNameError(null);
    return true;
  };

  const validateStep2 = (): boolean => {
    const validLayout = AVAILABLE_LAYOUTS.some((l) => l.id === layoutId);
    if (!validLayout) {
      setSetupError('Please select an available photo layout.');
      return false;
    }
    if (
      !Number.isInteger(maxPlayers) ||
      maxPlayers < MIN_MAX_PLAYERS ||
      maxPlayers > MAX_MAX_PLAYERS
    ) {
      setSetupError(
        `Maximum players must be between ${MIN_MAX_PLAYERS} and ${MAX_MAX_PLAYERS}.`
      );
      return false;
    }
    setSetupError(null);
    return true;
  };

  const validateStep3 = (): boolean => {
    if (colorMode !== 'random' && colorMode !== 'manual') {
      setError('Choose how colors are assigned.');
      return false;
    }
    if (exceedsUniqueColors) {
      setError(
        `Only ${HUNT_COLORS.length} unique colors are available. Enable duplicate colors or lower maximum players.`
      );
      return false;
    }
    return true;
  };

  const handleNext = () => {
    if (advancingRef.current) return;
    advancingRef.current = true;
    queueMicrotask(() => {
      advancingRef.current = false;
    });

    setError(null);
    if (step === 1 && validateStep1()) {
      setStep(2);
    } else if (step === 2 && validateStep2()) {
      setStep(3);
    }
  };

  const handleBackStep = () => {
    createIntentRef.current = false;
    setError(null);
    setStep((prev) => (prev > 1 ? ((prev - 1) as WizardStep) : 1));
  };

  const handleFormKeyDown = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Enter') return;

    // A held Enter on Step 2 would repeat into Step 3 and submit the new button.
    if (event.repeat) {
      event.preventDefault();
      return;
    }

    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const tag = target.tagName;
    if (tag === 'BUTTON' || tag === 'A' || tag === 'TEXTAREA') return;

    if (step < 3) {
      event.preventDefault();
      handleNext();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const requested = createIntentRef.current;
    createIntentRef.current = false;

    // Steps 1–2, and the click that first lands on Step 3, never create a room.
    if (!requested || step !== 3) {
      if (!requested && step < 3) handleNext();
      return;
    }

    if (submittingRef.current) return;

    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }
    if (!validateStep3()) {
      return;
    }

    const payload = {
      hostName: hostName.trim(),
      layoutId,
      maxPlayers,
      colorAssignmentMode: colorMode,
      allowDuplicateColors,
      votingEnabled,
    };

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/color-hunt/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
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
      submittingRef.current = false;
      setIsSubmitting(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Connection unavailable. Please try again.'
      );
    }
  };

  const currentMeta = STEP_META[step];

  return (
    <main className="min-h-dvh bg-[#EFE6D5] flex flex-col items-center kuwadro-page font-sans text-[#3D2314] relative overflow-x-clip">
      <div className="fixed inset-0 kuwadro-bg z-0 pointer-events-none" aria-hidden="true" />
      <div className="fixed inset-0 kuwadro-noise z-0 pointer-events-none" aria-hidden="true" />

      {/* Header — Back navigates to previous step on Steps 2/3, or /color-hunt on Step 1 */}
      <header
        className={`relative z-30 w-full mx-auto mb-4 sm:mb-6 ${
          isMobileMode ? 'max-w-md' : 'max-w-2xl'
        }`}
      >
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:gap-4">
          {step === 1 ? (
            <Link
              href="/color-hunt"
              aria-label="Back to Color Hunt"
              className="min-h-[38px] min-w-[38px] sm:min-h-[40px] text-[#FFE8D1] bg-[#8B4513] font-bold border-2 border-[#3D2314] px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm hover:translate-x-[1px] hover:translate-y-[1px] shadow-[3px_3px_0_0_#3D2314] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all inline-flex gap-1.5 items-center justify-center rounded-sm whitespace-nowrap shrink-0"
            >
              <span aria-hidden="true" className="text-sm sm:text-base leading-none">←</span>
              {!isMobileMode && <span className="hidden sm:inline">Back</span>}
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleBackStep}
              aria-label={`Back to Step ${step - 1}`}
              className="min-h-[38px] min-w-[38px] sm:min-h-[40px] text-[#FFE8D1] bg-[#8B4513] font-bold border-2 border-[#3D2314] px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm hover:translate-x-[1px] hover:translate-y-[1px] shadow-[3px_3px_0_0_#3D2314] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all inline-flex gap-1.5 items-center justify-center rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span aria-hidden="true" className="text-sm sm:text-base leading-none">←</span>
              {!isMobileMode && <span className="hidden sm:inline">Back</span>}
            </button>
          )}

          <h1
            className="text-[clamp(1.2rem,4.8vw,2rem)] font-black text-[#3D2314] tracking-tight uppercase drop-shadow-sm text-center leading-tight truncate"
            style={{ fontFamily: 'ui-serif, Georgia, serif' }}
          >
            Create Game
          </h1>

          <InterfaceModeToggle />
        </div>
      </header>

      {/* Wizard Card */}
      <section
        className={`relative z-10 w-full flex-1 flex flex-col justify-start sm:justify-center pb-8 ${
          isMobileMode ? 'max-w-md' : 'max-w-xl'
        }`}
      >
        <form
          onSubmit={handleSubmit}
          onKeyDown={handleFormKeyDown}
          noValidate
          className="bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] sm:shadow-[8px_8px_0_0_#3D2314] p-4 sm:p-6 flex flex-col gap-5"
        >
          {/* Compact Retro Progress Indicator */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-[0.16em] text-[#8B4513]">
              <span aria-live="polite">Step {step} of 3</span>
              <span className="font-mono text-[#6B4E31]">
                {step === 1 ? 'Host' : step === 2 ? 'Setup' : 'Colors'}
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={3}
              aria-valuenow={step}
              aria-label={`Step ${step} of 3: ${currentMeta.title}`}
              className="grid grid-cols-3 gap-1.5"
            >
              {([1, 2, 3] as const).map((s) => (
                <div
                  key={s}
                  className={`h-2.5 rounded-sm border-2 border-[#3D2314] transition-colors ${
                    s <= step ? 'bg-[#D97732]' : 'bg-[#FFE8D1]/70'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Step Heading */}
          <div>
            <h2
              className="text-xl sm:text-2xl font-black text-[#3D2314] tracking-tight leading-tight"
              style={{ fontFamily: 'ui-serif, Georgia, serif' }}
            >
              {currentMeta.title}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#6B4E31] font-serif italic">
              {currentMeta.subtitle}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="bg-[#3D2314] text-[#FFE8D1] border-2 border-[#D97732] px-3.5 py-2.5 rounded-sm text-xs sm:text-sm font-medium"
            >
              {error}
            </div>
          )}

          {/* ───── STEP 1: HOST INFORMATION ───── */}
          {step === 1 && (
            <div className="flex flex-col gap-2">
              <label
                htmlFor="host-name"
                className="text-xs font-black uppercase tracking-[0.16em] text-[#3D2314]"
              >
                Host Display Name
              </label>
              <input
                id="host-name"
                type="text"
                value={hostName}
                onChange={(e) => {
                  setHostName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                maxLength={24}
                placeholder="e.g., Alex"
                autoComplete="name"
                aria-invalid={Boolean(nameError)}
                aria-describedby={nameError ? 'host-name-error' : undefined}
                className="w-full min-h-[48px] px-3.5 py-2.5 bg-[#FFE8D1] text-[#3D2314] placeholder:text-[#6B4E31]/55 border-2 border-[#3D2314] rounded-sm text-base font-bold focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#D97732]"
              />
              {nameError ? (
                <p id="host-name-error" role="alert" className="text-xs font-bold text-[#991B1B]">
                  {nameError}
                </p>
              ) : (
                <p className="text-[11px] font-mono text-[#6B4E31]">
                  2–24 characters · No account required
                </p>
              )}
            </div>
          )}

          {/* ───── STEP 2: GAME SETUP ───── */}
          {step === 2 && (
            <div className="flex flex-col gap-5">
              {/* Photo Layout */}
              <fieldset className="flex flex-col gap-2">
                <legend className="text-xs font-black uppercase tracking-[0.16em] text-[#3D2314] mb-1">
                  Photo Layout
                </legend>
                <div
                  className={`grid gap-2 ${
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
                        onClick={() => {
                          setLayoutId(layout.id);
                          if (setupError) setSetupError(null);
                        }}
                        className={`min-h-[52px] p-2.5 rounded-sm border-2 text-left transition-all cursor-pointer flex flex-col justify-between gap-1 ${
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
                  onChange={(e) => {
                    setMaxPlayers(Number(e.target.value));
                    if (setupError) setSetupError(null);
                  }}
                  className="w-full accent-[#D97732] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono text-[#6B4E31]">
                  <span>{MIN_MAX_PLAYERS}</span>
                  <span>Host counts as one player</span>
                  <span>{MAX_MAX_PLAYERS}</span>
                </div>
              </div>

              {setupError && (
                <p role="alert" className="text-xs font-bold text-[#991B1B]">
                  {setupError}
                </p>
              )}
            </div>
          )}

          {/* ───── STEP 3: COLOR SETTINGS ───── */}
          {step === 3 && (
            <div className="flex flex-col gap-4">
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
                        className={`min-h-[60px] p-3 rounded-sm border-2 text-left transition-all cursor-pointer ${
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
              <label className="flex items-center justify-between gap-3 p-3.5 bg-[#FFE8D1] border-2 border-[#3D2314] rounded-sm cursor-pointer">
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs sm:text-sm font-black uppercase tracking-wide text-[#3D2314]">
                    Allow Duplicate Colors
                  </span>
                  <span className="text-[11px] text-[#6B4E31] leading-snug">
                    {allowDuplicateColors
                      ? 'Enabled: multiple players may share the same color.'
                      : `Disabled: every player must have a unique color (${HUNT_COLORS.length} available).`}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={allowDuplicateColors}
                  onChange={(e) => setAllowDuplicateColors(e.target.checked)}
                  className="w-5 h-5 accent-[#D97732] shrink-0 cursor-pointer"
                />
              </label>

              {/* Enable Voting Toggle */}
              <label className="flex items-center justify-between gap-3 p-3.5 bg-[#FFE8D1] border-2 border-[#3D2314] rounded-sm cursor-pointer">
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs sm:text-sm font-black uppercase tracking-wide text-[#3D2314]">
                    Enable Voting
                  </span>
                  <span className="text-[11px] text-[#6B4E31] leading-snug">
                    Let players vote for their favorite Color Hunt photo layout after everyone finishes.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={votingEnabled}
                  onChange={(e) => setVotingEnabled(e.target.checked)}
                  className="w-5 h-5 accent-[#D97732] shrink-0 cursor-pointer"
                />
              </label>

              {exceedsUniqueColors && (
                <p role="alert" className="text-xs font-bold text-[#991B1B]">
                  Only {HUNT_COLORS.length} unique colors are available for {maxPlayers} players. Enable duplicate colors or go back to lower maximum players.
                </p>
              )}

              {/* Compact Summary Before Creating */}
              <div className="bg-[#FFE8D1]/65 border-2 border-dashed border-[#3D2314]/35 rounded-sm p-3 text-[11px] font-mono text-[#6B4E31] flex flex-wrap justify-between gap-2">
                <span>Host: <strong className="text-[#3D2314]">{hostName.trim()}</strong></span>
                <span>Layout: <strong className="text-[#3D2314]">{AVAILABLE_LAYOUTS.find((l) => l.id === layoutId)?.name}</strong></span>
                <span>Max: <strong className="text-[#3D2314]">{maxPlayers}</strong></span>
              </div>
            </div>
          )}

          {/* Wizard Navigation Footer */}
          <div className="flex items-center gap-2.5 pt-1">
            {step > 1 && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleBackStep}
                className="min-h-[48px] px-4 sm:px-5 bg-[#FFE8D1] text-[#3D2314] border-2 border-[#3D2314] rounded-sm font-black text-xs sm:text-sm uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                Back
              </button>
            )}

            {step < 3 ? (
              <button
                key="wizard-continue"
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  handleNext();
                }}
                className="flex-1 min-h-[48px] bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-[3px] border-[#3D2314] rounded-sm font-black text-xs sm:text-sm uppercase tracking-widest shadow-[4px_4px_0_0_#3D2314] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition-all cursor-pointer"
              >
                Continue →
              </button>
            ) : (
              <button
                key="wizard-create"
                type="submit"
                disabled={isSubmitting || exceedsUniqueColors}
                onClick={() => {
                  createIntentRef.current = true;
                }}
                className="flex-1 min-h-[50px] bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-[3px] border-[#3D2314] rounded-sm font-black text-xs sm:text-sm uppercase tracking-widest shadow-[4px_4px_0_0_#3D2314] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Creating Room...' : 'Create Private Room'}
              </button>
            )}
          </div>
        </form>
      </section>
    </main>
  );
}
