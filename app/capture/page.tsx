"use client";

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import CameraView from '@/components/CameraView';
import InterfaceModeToggle from '@/components/InterfaceModeToggle';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';
import { getLayoutById } from '@/lib/layouts';

const CaptureContent = () => {
  const searchParams = useSearchParams();
  const layoutId = searchParams.get('layout');
  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  const selectedLayout = getLayoutById(layoutId);

  return (
    <main className="min-h-dvh bg-[#EFE6D5] flex flex-col font-sans text-[#3D2314] relative overflow-x-clip">
      {/* Background decoration */}
      <div className="fixed inset-0 kuwadro-bg z-0 pointer-events-none" aria-hidden="true" />
      <div className="fixed inset-0 kuwadro-noise z-0 pointer-events-none" aria-hidden="true" />

      {/* Top bar adapts cleanly to Mobile Mode vs Desktop Mode */}
      <header
        className={`relative z-30 w-full mx-auto px-3 sm:px-5 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2 sm:pb-3 transition-[max-width] duration-200 ${
          isMobileMode ? 'max-w-md' : 'max-w-6xl sm:pt-4 sm:pb-4'
        }`}
      >
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => window.location.href = '/choose-layout'}
            aria-label="Choose a new frame"
            className="min-h-[38px] sm:min-h-[40px] text-[#FFE8D1] bg-[#8B4513] font-bold border-2 border-[#3D2314] px-2.5 sm:px-4 py-1.5 hover:translate-x-[1px] hover:translate-y-[1px] shadow-[3px_3px_0_0_#3D2314] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all inline-flex gap-1.5 items-center rounded-sm text-xs sm:text-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span aria-hidden="true" className="leading-none">←</span>
            {isMobileMode ? (
              <span>Frame</span>
            ) : (
              <>
                <span className="hidden sm:inline">New Frame</span>
                <span className="sm:hidden">Frame</span>
              </>
            )}
          </button>

          <h1
            className={`font-black text-[#3D2314] tracking-tight uppercase drop-shadow-sm text-center leading-none truncate ${
              isMobileMode
                ? 'text-[clamp(1.1rem,4.5vw,1.65rem)]'
                : 'text-[clamp(1.25rem,4vw,2.5rem)]'
            }`}
            style={{ fontFamily: "ui-serif, Georgia, serif" }}
          >
            {selectedLayout.name}
          </h1>

          <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
            {!isMobileMode && (
              <div className="hidden sm:block bg-[#D97732] text-[#FFE8D1] px-3 py-1.5 rounded-sm text-xs font-black border-2 border-[#3D2314] uppercase shadow-[2px_2px_0px_0px_#3D2314] whitespace-nowrap">
                {selectedLayout.count} {selectedLayout.count === 1 ? 'SHOT' : 'SHOTS'}
              </div>
            )}
            <InterfaceModeToggle />
          </div>
        </div>
      </header>

      {/* Camera workspace — compact column in Mobile Mode, booth workspace in Desktop Mode */}
      <section
        className={`relative z-10 flex-1 w-full flex flex-col min-h-0 ${
          isMobileMode
            ? 'items-stretch md:items-center md:justify-center md:px-4 md:pb-6'
            : 'items-center justify-start sm:justify-center px-2 sm:px-6 pb-6'
        }`}
      >
        <CameraView layout={selectedLayout} />
      </section>
    </main>
  );
};

const CapturePage = () => {
  return (
    <Suspense
      fallback={
        <div className="min-h-dvh bg-[#EFE6D5] flex items-center justify-center text-[#3D2314] font-bold px-4 text-center">
          Loading session...
        </div>
      }
    >
      <CaptureContent />
    </Suspense>
  );
};

export default CapturePage;
