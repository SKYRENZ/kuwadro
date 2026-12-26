"use client";

import React from 'react';
import Link from 'next/link';
import InterfaceModeToggle from '@/components/InterfaceModeToggle';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';

export default function ColorHuntEntryPage() {
  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  return (
    <main className="min-h-dvh bg-[#EFE6D5] flex flex-col items-center kuwadro-page font-sans text-[#3D2314] relative overflow-x-clip">
      {/* Background decoration */}
      <div className="fixed inset-0 kuwadro-bg z-0 pointer-events-none" aria-hidden="true" />
      <div className="fixed inset-0 kuwadro-noise z-0 pointer-events-none" aria-hidden="true" />

      {/* Header */}
      <header
        className={`relative z-30 w-full mx-auto mb-6 sm:mb-10 ${
          isMobileMode ? 'max-w-md' : 'max-w-4xl'
        }`}
      >
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:gap-4">
          <Link
            href="/modes"
            aria-label="Back to mode selection"
            className="min-h-[38px] min-w-[38px] sm:min-h-[40px] text-[#FFE8D1] bg-[#8B4513] font-bold border-2 border-[#3D2314] px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm hover:translate-x-[1px] hover:translate-y-[1px] shadow-[3px_3px_0_0_#3D2314] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all inline-flex gap-1.5 items-center justify-center rounded-sm whitespace-nowrap shrink-0"
          >
            <span aria-hidden="true" className="text-sm sm:text-base leading-none">←</span>
            {!isMobileMode && <span className="hidden sm:inline">Modes</span>}
          </Link>

          <h1
            className={`font-black text-[#3D2314] tracking-tight uppercase drop-shadow-sm text-center leading-tight truncate ${
              isMobileMode
                ? 'text-[clamp(1.25rem,5vw,1.75rem)]'
                : 'text-[clamp(1.5rem,4.5vw,2.5rem)]'
            }`}
            style={{ fontFamily: "ui-serif, Georgia, serif" }}
          >
            Color Hunt
          </h1>

          <InterfaceModeToggle />
        </div>

        <p className="mt-2 text-[#6B4E31] font-serif italic text-xs sm:text-sm md:text-base text-center max-w-md mx-auto">
          Find your color, capture your world, and compare with friends.
        </p>
      </header>

      {/* Main Entry Actions */}
      <section
        className={`relative z-10 flex-1 w-full flex flex-col items-center justify-start sm:justify-center pb-8 ${
          isMobileMode ? 'max-w-md' : 'max-w-3xl'
        }`}
      >
        {/* Decorative Color Palette Dots */}
        <div className="flex items-center gap-2 mb-6" aria-hidden="true">
          <span className="w-4 h-4 rounded-full bg-[#D97732] border-2 border-[#3D2314]" />
          <span className="w-4 h-4 rounded-full bg-[#EF4444] border-2 border-[#3D2314]" />
          <span className="w-4 h-4 rounded-full bg-[#EAB308] border-2 border-[#3D2314]" />
          <span className="w-4 h-4 rounded-full bg-[#22C55E] border-2 border-[#3D2314]" />
          <span className="w-4 h-4 rounded-full bg-[#3B82F6] border-2 border-[#3D2314]" />
        </div>

        <div
          className={`w-full grid gap-4 sm:gap-6 ${
            isMobileMode ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
          }`}
        >
          {/* CREATE GAME */}
          <Link
            href="/color-hunt/create"
            className="group flex flex-col items-center text-center p-5 sm:p-7 bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0px_0px_#3D2314] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[4px_4px_0px_0px_#3D2314] active:translate-x-[6px] active:translate-y-[6px] active:shadow-none transition-all duration-150 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#D97732]"
          >
            <div className="w-12 h-12 sm:w-14 sm:h-14 mb-3 rounded-full bg-[#D97732] border-[3px] border-[#3D2314] text-[#FFE8D1] flex items-center justify-center shadow-[3px_3px_0_0_#3D2314]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </div>
            <h2
              className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#3D2314] mb-1.5"
              style={{ fontFamily: 'ui-serif, Georgia, serif' }}
            >
              Create Game
            </h2>
            <p className="text-xs sm:text-sm text-[#6B4E31] font-serif italic leading-relaxed mb-4 flex-1">
              Host a private room, choose a photo layout, and invite friends with a code or QR link.
            </p>
            <span className="w-full min-h-[44px] inline-flex items-center justify-center px-4 py-2 bg-[#D97732] border-2 border-[#3D2314] text-[#FFE8D1] font-bold text-xs sm:text-sm uppercase tracking-widest rounded-sm">
              Host a Room
            </span>
          </Link>

          {/* JOIN GAME */}
          <Link
            href="/color-hunt/join"
            className="group flex flex-col items-center text-center p-5 sm:p-7 bg-[#3D2314] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0px_0px_#D97732] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[4px_4px_0px_0px_#D97732] active:translate-x-[6px] active:translate-y-[6px] active:shadow-none transition-all duration-150 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#D97732]"
          >
            <div className="w-12 h-12 sm:w-14 sm:h-14 mb-3 rounded-full bg-[#FFE8D1] border-[3px] border-[#D97732] text-[#3D2314] flex items-center justify-center shadow-[3px_3px_0_0_#D97732]">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
            </div>
            <h2
              className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#FFE8D1] mb-1.5"
              style={{ fontFamily: 'ui-serif, Georgia, serif' }}
            >
              Join Game
            </h2>
            <p className="text-xs sm:text-sm text-[#FFE8D1]/80 font-serif italic leading-relaxed mb-4 flex-1">
              Enter a room code or follow an invitation link to play without creating an account.
            </p>
            <span className="w-full min-h-[44px] inline-flex items-center justify-center px-4 py-2 bg-[#FFE8D1] border-2 border-[#D97732] text-[#3D2314] font-bold text-xs sm:text-sm uppercase tracking-widest rounded-sm">
              Enter Room
            </span>
          </Link>
        </div>

        {/* Concise How It Works */}
        <div className="mt-7 sm:mt-10 w-full bg-[#FFE8D1]/70 border-2 border-[#3D2314]/30 rounded-sm p-4 sm:p-5 text-center">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#8B4513] mb-2">
            How It Works
          </p>
          <p className="text-xs sm:text-sm text-[#6B4E31] font-serif leading-relaxed">
            1. Get a color &amp; photo layout · 2. Snap matching objects (accept or discard each shot) · 3. Compare finished layouts together.
          </p>
        </div>
      </section>
    </main>
  );
}
