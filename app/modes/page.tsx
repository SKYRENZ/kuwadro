"use client";

import React from 'react';
import Link from 'next/link';
import InterfaceModeToggle from '@/components/InterfaceModeToggle';
import ModeSelector from '@/components/ModeSelector';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';

export default function ModesPage() {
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
            href="/"
            aria-label="Back to home"
            className="min-h-[38px] min-w-[38px] sm:min-h-[40px] text-[#FFE8D1] bg-[#8B4513] font-bold border-2 border-[#3D2314] px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm hover:translate-x-[1px] hover:translate-y-[1px] shadow-[3px_3px_0_0_#3D2314] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all inline-flex gap-1.5 items-center justify-center rounded-sm whitespace-nowrap shrink-0"
          >
            <span aria-hidden="true" className="text-sm sm:text-base leading-none">←</span>
            {!isMobileMode && <span className="hidden sm:inline">Home</span>}
          </Link>

          <h1
            className={`font-black text-[#3D2314] tracking-tight uppercase drop-shadow-sm text-center leading-tight truncate ${
              isMobileMode
                ? 'text-[clamp(1.2rem,5vw,1.7rem)]'
                : 'text-[clamp(1.4rem,4.5vw,2.5rem)]'
            }`}
            style={{ fontFamily: 'ui-serif, Georgia, serif' }}
          >
            Choose Experience
          </h1>

          <InterfaceModeToggle />
        </div>

        <p className="mt-2 text-[#6B4E31] font-serif italic text-xs sm:text-sm md:text-base text-center max-w-md mx-auto">
          Pick classic Photo Booth or jump into a multiplayer Color Hunt.
        </p>
      </header>

      <section className="relative z-10 flex-1 w-full flex flex-col items-center justify-start sm:justify-center pb-8">
        <ModeSelector />
      </section>
    </main>
  );
}
