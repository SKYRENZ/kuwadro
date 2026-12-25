import Link from "next/link";
import InterfaceModeToggle from "@/components/InterfaceModeToggle";
import ModeSelector from "@/components/ModeSelector";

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

      <div className="relative z-10 flex flex-col items-center text-center w-full max-w-4xl mx-auto py-8 sm:py-12">
        {/* Decorative Retro Lines */}
        <div className="flex gap-1.5 sm:gap-2 mb-4 sm:mb-6 opacity-80" aria-hidden="true">
          <div className="h-2.5 sm:h-3 w-10 sm:w-16 bg-[#D2691E] rounded-full" />
          <div className="h-2.5 sm:h-3 w-6 sm:w-8 bg-[#8B4513] rounded-full" />
          <div className="h-2.5 sm:h-3 w-10 sm:w-16 bg-[#CD853F] rounded-full" />
        </div>

        {/* Logo/Brand */}
        <h1
          className="text-[clamp(2.5rem,10vw,5.25rem)] font-black tracking-tighter text-[#3D2314] mb-3 sm:mb-4 drop-shadow-sm uppercase leading-[0.95] break-words"
          style={{ fontFamily: "ui-serif, Georgia, serif" }}
        >
          Kuwadro
        </h1>

        {/* Tagline */}
        <p className="text-sm sm:text-lg md:text-xl text-[#6B4E31] max-w-xl font-serif italic mb-7 sm:mb-10 leading-relaxed px-2">
          Choose your experience — classic retro photo booth or multiplayer color challenge.
        </p>

        {/* Application Mode Selection */}
        <ModeSelector />

        <p className="mt-6 sm:mt-8 text-[11px] sm:text-xs font-mono text-[#6B4E31]/80 uppercase tracking-wider">
          Privacy-first · Browser-powered · Free Photo Booth
        </p>
        <Link href="/choose-layout" className="sr-only">
          Start Photo Booth Session
        </Link>
      </div>
    </main>
  );
}
