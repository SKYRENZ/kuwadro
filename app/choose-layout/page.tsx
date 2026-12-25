"use client";

import React from 'react';
import { useRouter } from 'next/navigation';
import LayoutSelector from '@/components/LayoutSelector';
import InterfaceModeToggle from '@/components/InterfaceModeToggle';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';

const ChooseLayoutPage = () => {
  const router = useRouter();
  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  const handleSelect = (layout: { id: string }) => {
    router.push(`/capture?layout=${layout.id}`);
  };

  return (
    <main className="min-h-dvh bg-[#EFE6D5] flex flex-col items-center kuwadro-page font-sans text-[#3D2314] relative overflow-x-clip">
      {/* Background decoration */}
      <div className="fixed inset-0 kuwadro-bg z-0 pointer-events-none" aria-hidden="true" />
      <div className="fixed inset-0 kuwadro-noise z-0 pointer-events-none" aria-hidden="true" />

      {/* Header adapts to selected interface mode */}
      <header
        className={`relative z-30 w-full mx-auto transition-[max-width] duration-200 ${
          isMobileMode ? 'max-w-md mb-4' : 'max-w-5xl mb-6 sm:mb-8'
        }`}
      >
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => window.location.href = '/'}
            aria-label="Back to home"
            className="min-h-[38px] min-w-[38px] sm:min-h-[40px] text-[#FFE8D1] bg-[#8B4513] font-bold border-2 border-[#3D2314] px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm hover:translate-x-[1px] hover:translate-y-[1px] shadow-[3px_3px_0_0_#3D2314] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all inline-flex gap-1.5 items-center justify-center rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span aria-hidden="true" className="text-sm sm:text-base leading-none">←</span>
            {!isMobileMode && <span className="hidden sm:inline">Back</span>}
          </button>

          <h1
            className={`font-black text-[#3D2314] tracking-tight uppercase drop-shadow-sm text-center leading-tight truncate ${
              isMobileMode
                ? 'text-[clamp(1.25rem,5vw,1.75rem)]'
                : 'text-[clamp(1.4rem,4.5vw,2.5rem)]'
            }`}
            style={{ fontFamily: "ui-serif, Georgia, serif" }}
          >
            Choose Layout
          </h1>

          <InterfaceModeToggle />
        </div>

        <p
          className={`mt-1.5 sm:mt-2 text-[#6B4E31] font-serif italic text-center ${
            isMobileMode ? 'text-xs' : 'text-sm sm:text-base'
          }`}
        >
          Select a frame style to start shooting
        </p>
      </header>

      <section className="relative z-10 flex-1 w-full flex flex-col items-center justify-start sm:justify-center pb-4">
        <LayoutSelector onSelect={handleSelect} mode={effectiveMode} />
      </section>
    </main>
  );
};

export default ChooseLayoutPage;
