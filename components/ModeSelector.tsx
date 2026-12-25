"use client";

import React from 'react';
import Link from 'next/link';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';

export default function ModeSelector() {
  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  return (
    <div
      className={`w-full mx-auto grid gap-4 sm:gap-6 ${
        isMobileMode
          ? 'max-w-sm grid-cols-1'
          : 'max-w-3xl grid-cols-1 sm:grid-cols-2'
      }`}
    >
      {/* Photo Booth Mode Card */}
      <Link
        href="/choose-layout"
        className="group relative flex flex-col items-center text-center p-5 sm:p-7 bg-[#E2D2B8] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0px_0px_#3D2314] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[4px_4px_0px_0px_#3D2314] active:translate-x-[6px] active:translate-y-[6px] active:shadow-none transition-all duration-150 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#D97732]"
      >
        <div className="w-14 h-14 sm:w-16 sm:h-16 mb-3 sm:mb-4 rounded-full bg-[#D97732] border-[3px] border-[#3D2314] text-[#FFE8D1] flex items-center justify-center shadow-[3px_3px_0_0_#3D2314] group-hover:scale-105 transition-transform">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-7 h-7 sm:w-8 sm:h-8"
            aria-hidden="true"
          >
            <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
            <circle cx="12" cy="13" r="3" />
          </svg>
        </div>

        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#8B4513] mb-1">
          Classic Mode
        </span>
        <h2
          className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#3D2314] mb-2"
          style={{ fontFamily: 'ui-serif, Georgia, serif' }}
        >
          Photo Booth
        </h2>
        <p className="text-xs sm:text-sm text-[#6B4E31] font-serif italic leading-relaxed mb-4 flex-1">
          Capture memories with customizable photo layouts.
        </p>

        <span className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#D97732] border-2 border-[#3D2314] text-[#FFE8D1] font-bold text-xs sm:text-sm uppercase tracking-widest rounded-sm">
          Open Booth <span aria-hidden="true">→</span>
        </span>
      </Link>

      {/* Color Hunt Mode Card */}
      <Link
        href="/color-hunt"
        className="group relative flex flex-col items-center text-center p-5 sm:p-7 bg-[#3D2314] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0px_0px_#D97732] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[4px_4px_0px_0px_#D97732] active:translate-x-[6px] active:translate-y-[6px] active:shadow-none transition-all duration-150 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#D97732]"
      >
        <div className="w-14 h-14 sm:w-16 sm:h-16 mb-3 sm:mb-4 rounded-full bg-[#FFE8D1] border-[3px] border-[#D97732] text-[#3D2314] flex items-center justify-center shadow-[3px_3px_0_0_#D97732] group-hover:scale-105 transition-transform">
          <div className="grid grid-cols-2 gap-1" aria-hidden="true">
            <span className="w-3.5 h-3.5 rounded-full bg-[#D97732] border border-[#3D2314]" />
            <span className="w-3.5 h-3.5 rounded-full bg-[#3B82F6] border border-[#3D2314]" />
            <span className="w-3.5 h-3.5 rounded-full bg-[#22C55E] border border-[#3D2314]" />
            <span className="w-3.5 h-3.5 rounded-full bg-[#EAB308] border border-[#3D2314]" />
          </div>
        </div>

        <span className="text-[10px] font-black uppercase tracking-[0.2em] text-[#D97732] mb-1">
          Multiplayer Challenge
        </span>
        <h2
          className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#FFE8D1] mb-2"
          style={{ fontFamily: 'ui-serif, Georgia, serif' }}
        >
          Color Hunt
        </h2>
        <p className="text-xs sm:text-sm text-[#FFE8D1]/80 font-serif italic leading-relaxed mb-4 flex-1">
          Find your color, capture your world, and compare with friends.
        </p>

        <span className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#FFE8D1] border-2 border-[#D97732] text-[#3D2314] font-bold text-xs sm:text-sm uppercase tracking-widest rounded-sm">
          Play Color Hunt <span aria-hidden="true">→</span>
        </span>
      </Link>
    </div>
  );
}
