import Link from "next/link";
import InterfaceModeToggle from "@/components/InterfaceModeToggle";

export default function Home() {
  return (
    <main className="relative min-h-dvh bg-[#EFE6D5] overflow-x-clip flex flex-col items-center justify-center kuwadro-page font-sans">
      {/* Background decoration - Vintage radial gradient */}
      <div className="fixed inset-0 kuwadro-bg z-0 pointer-events-none" aria-hidden="true" />

      {/* Retro noise/grain overlay */}
      <div className="fixed inset-0 kuwadro-noise z-0 pointer-events-none" aria-hidden="true" />

      {/* Top-right interface mode selector */}
      <div className="fixed top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-40">
        <InterfaceModeToggle />
      </div>

      <div className="relative z-10 flex flex-col items-center text-center w-full max-w-3xl mx-auto py-8 sm:py-12">
        {/* Decorative Retro Lines */}
        <div className="flex gap-1.5 sm:gap-2 mb-5 sm:mb-8 opacity-80" aria-hidden="true">
          <div className="h-2.5 sm:h-3 w-10 sm:w-16 bg-[#D2691E] rounded-full" />
          <div className="h-2.5 sm:h-3 w-6 sm:w-8 bg-[#8B4513] rounded-full" />
          <div className="h-2.5 sm:h-3 w-10 sm:w-16 bg-[#CD853F] rounded-full" />
        </div>

        {/* Logo/Brand */}
        <h1
          className="text-[clamp(2.75rem,11vw,6rem)] font-black tracking-tighter text-[#3D2314] mb-3 sm:mb-5 drop-shadow-sm uppercase leading-[0.95] break-words"
          style={{ fontFamily: "ui-serif, Georgia, serif" }}
        >
          Kuwadro
        </h1>

        {/* Tagline */}
        <p className="text-lg sm:text-2xl md:text-3xl text-[#8B4513] font-serif font-bold italic mb-3 sm:mb-4 px-2">
          Capture Moments. Create Memories.
        </p>

        {/* Brief Description */}
        <p className="text-sm sm:text-base md:text-lg text-[#6B4E31] max-w-xl font-serif leading-relaxed mb-8 sm:mb-12 px-2">
          A privacy-first digital photo booth and multiplayer color challenge — right in your browser, with vintage framing and instant downloads.
        </p>

        {/* Primary Action Button - Tactile / Physical Retro Style */}
        <Link
          href="/modes"
          className="group relative inline-flex items-center justify-center gap-3 min-h-[54px] px-7 sm:px-10 py-3.5 sm:py-5 bg-[#D97732] border-4 border-[#3D2314] text-[#FFE8D1] font-bold text-base sm:text-xl uppercase tracking-widest rounded-sm transition-all duration-150 shadow-[5px_5px_0px_0px_#3D2314] sm:shadow-[6px_6px_0px_0px_#3D2314] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[3px_3px_0px_0px_#3D2314] sm:hover:shadow-[4px_4px_0px_0px_#3D2314] active:translate-x-[5px] active:translate-y-[5px] active:shadow-none focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#3D2314]"
        >
          <span className="relative flex items-center gap-2.5 sm:gap-3">
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5 sm:w-7 sm:h-7 shrink-0" aria-hidden="true">
              <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
              <circle cx="12" cy="13" r="3" />
            </svg>
            Get Started
          </span>
        </Link>

        <p className="mt-7 sm:mt-10 text-[11px] sm:text-xs font-mono text-[#6B4E31]/80 uppercase tracking-wider">
          Privacy-first · Browser-powered · No account required
        </p>
      </div>
    </main>
  );
}
