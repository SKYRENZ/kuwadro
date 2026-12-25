"use client";

import React from 'react';
import { LAYOUTS, type LayoutConfig } from '@/lib/layouts';
import type { ResolvedInterfaceMode } from '@/lib/interfaceMode';

interface LayoutSelectorProps {
  onSelect: (layout: LayoutConfig) => void;
  mode?: ResolvedInterfaceMode;
}

const LayoutSelector = ({ onSelect, mode = 'mobile' }: LayoutSelectorProps) => {
  const isMobileMode = mode === 'mobile';

  return (
    <div
      className={`w-full mx-auto transition-[max-width] duration-200 ${
        isMobileMode ? 'max-w-md' : 'max-w-5xl'
      }`}
    >
      <div
        className={
          isMobileMode
            ? 'grid grid-cols-2 gap-2.5 sm:gap-3'
            : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5'
        }
      >
        {LAYOUTS.map((layout) => {
          const isVerticalStrip =
            layout.type === 'strip' && layout.orientation === 'portrait';
          const isHorizontalStrip =
            layout.type === 'strip' && layout.orientation === 'landscape';

          return (
            <button
              key={layout.id}
              type="button"
              disabled={layout.locked}
              aria-disabled={layout.locked}
              onClick={() => !layout.locked && onSelect(layout)}
              className={`
                relative group flex flex-col items-center justify-between w-full h-full border-[3px] rounded-sm transition-all duration-150 min-h-[44px]
                ${isMobileMode ? 'p-2.5' : 'p-2.5 sm:p-4 sm:border-4'}
                ${layout.locked
                  ? 'bg-[#1a1a1a] border-black/40 opacity-85 cursor-not-allowed'
                  : 'bg-[#E2D2B8] border-[#3D2314] cursor-pointer shadow-[4px_4px_0px_0px_#3D2314] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_0px_#3D2314] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-[#D97732]'}
                ${!layout.locked && !isMobileMode ? 'sm:shadow-[7px_7px_0px_0px_#3D2314]' : ''}
              `}
            >
              {/* Proportional visual preview container (keeps cards uniform height) */}
              <div className="w-full h-[92px] sm:h-[120px] mb-2 flex items-center justify-center">
                <div
                  className={`
                    border grid gap-1 p-1 transition-colors duration-150
                    ${isMobileMode ? '' : 'sm:border-2 sm:gap-1.5 sm:p-1.5'}
                    ${layout.locked ? 'bg-black/25 border-white/10' : 'bg-[#FFE8D1] border-[#3D2314]'}
                    ${layout.preview.gridClass}
                    ${
                      isVerticalStrip
                        ? 'h-full aspect-[1/2]'
                        : isHorizontalStrip
                        ? 'w-full max-h-full aspect-[16/7]'
                        : 'h-full max-w-full aspect-[4/3]'
                    }
                  `}
                >
                  {Array.from({ length: layout.count }).map((_, i) => (
                    <div
                      key={i}
                      className={`flex items-center justify-center border ${
                        layout.locked
                          ? 'bg-white/5 border-white/10'
                          : 'bg-[#3D2314]/15 border-[#3D2314]/35'
                      }`}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="12"
                        height="12"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        className={`${
                          isVerticalStrip ? 'w-2.5 h-2.5 sm:w-3 sm:h-3' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'
                        } ${layout.locked ? 'opacity-20 text-white' : 'opacity-35 text-[#3D2314]'}`}
                        aria-hidden="true"
                      >
                        <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                        <circle cx="9" cy="9" r="2" />
                        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                      </svg>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col items-center gap-0.5 min-w-0 w-full">
                <span
                  className={`font-black uppercase tracking-wide leading-tight truncate max-w-full ${
                    isMobileMode ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                  } ${layout.locked ? 'text-white/45' : 'text-[#3D2314]'}`}
                >
                  {layout.name}
                </span>
                {layout.locked ? (
                  <span className="text-[9px] sm:text-[10px] font-bold bg-white/10 text-white/65 px-2 py-0.5 mt-0.5 rounded-full uppercase tracking-tight border border-white/15 whitespace-nowrap">
                    Coming Soon
                  </span>
                ) : (
                  <span className="text-[10px] font-mono text-[#6B4E31] uppercase tracking-wide whitespace-nowrap">
                    {layout.count} {layout.count === 1 ? 'shot' : 'shots'}
                    {layout.type === 'strip'
                      ? layout.orientation === 'portrait'
                        ? ' · vert'
                        : ' · horiz'
                      : ''}
                  </span>
                )}
              </div>

              {/* Selection Indicator */}
              {!layout.locked && (
                <div
                  className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
                  aria-hidden="true"
                >
                  <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 bg-[#D97732] rounded-full border-2 border-[#3D2314]" />
                </div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default LayoutSelector;
