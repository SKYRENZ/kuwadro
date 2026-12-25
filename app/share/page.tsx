import React from 'react';
import { Metadata } from 'next';
import Link from 'next/link';
import InterfaceModeToggle from '@/components/InterfaceModeToggle';

type Props = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata(
  props: Props
): Promise<Metadata> {
  const params = await props.searchParams;
  const imgUrl = (params.img as string) || '';

  return {
    title: 'Shared Frame | Kuwadro',
    description: 'Check out this photo booth captured moment on Kuwadro!',
    openGraph: {
      title: 'Shared Frame | Kuwadro',
      description: 'Check out this photo booth captured moment on Kuwadro!',
      url: `https://kuwadro.vercel.app/share?img=${encodeURIComponent(imgUrl)}`,
      siteName: 'Kuwadro',
      images: imgUrl ? [{ url: imgUrl, width: 1200, height: 900 }] : [],
      locale: 'en_US',
      type: 'website',
    },
  };
}

export default async function SharePage(props: Props) {
  const params = await props.searchParams;
  const imgUrl = (params.img as string) || '';

  return (
    <main className="min-h-dvh bg-[#EFE6D5] flex flex-col items-center justify-between kuwadro-page font-sans text-[#3D2314] relative overflow-x-clip">
      {/* Background decoration */}
      <div className="fixed inset-0 kuwadro-bg z-0 pointer-events-none" aria-hidden="true" />
      <div className="fixed inset-0 kuwadro-noise z-0 pointer-events-none" aria-hidden="true" />

      {/* Top-right interface mode selector */}
      <div className="fixed top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-40">
        <InterfaceModeToggle />
      </div>

      {/* Header */}
      <header className="relative z-10 w-full max-w-2xl flex flex-col items-center text-center pt-2 sm:pt-4 mb-5 sm:mb-6">
        <h1
          className="text-[clamp(2rem,7vw,3rem)] font-black text-[#3D2314] tracking-tight uppercase drop-shadow-sm mb-1.5 sm:mb-2 leading-tight"
          style={{ fontFamily: "ui-serif, Georgia, serif" }}
        >
          Kuwadro
        </h1>
        <p className="text-sm sm:text-base font-serif italic text-[#6B4E31]">
          A memory captured in time.
        </p>
      </header>

      {/* Photo Frame Container */}
      <section className="relative z-10 w-full max-w-xl flex-1 flex items-center justify-center py-2">
        {imgUrl ? (
          <div className="bg-[#FFE8D1] p-3 sm:p-4 shadow-[8px_8px_0px_0px_#3D2314] sm:shadow-[12px_12px_0px_0px_#3D2314] border-4 border-[#3D2314] rounded-sm sm:rotate-1 hover:rotate-0 transition-transform duration-300 w-full max-w-md mx-auto">
            <div className="bg-[#3D2314] overflow-hidden border-2 border-[#3D2314] relative flex items-center justify-center">
              {/* External shared image URL — rendered directly to avoid optimization proxy costs */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imgUrl}
                alt="Shared Frame"
                className="w-full h-auto max-h-[60dvh] object-contain block"
              />
            </div>
            <div className="mt-3 sm:mt-4 flex justify-between items-end gap-2 px-1">
              <div className="flex flex-col min-w-0">
                <span className="text-[#3D2314] font-black text-base sm:text-lg tracking-tighter italic uppercase leading-none">
                  Kuwadro
                </span>
                <span className="text-[#3D2314]/60 font-mono text-[9px] sm:text-[10px] mt-1 truncate">
                  kuwadro.vercel.app
                </span>
              </div>
              <span className="text-[#3D2314]/50 font-mono text-[9px] sm:text-[10px] shrink-0">
                Captured Moment
              </span>
            </div>
          </div>
        ) : (
          <div className="bg-[#FFE8D1] p-6 sm:p-8 border-4 border-[#3D2314] text-center max-w-sm w-full rounded-sm shadow-[6px_6px_0px_0px_#3D2314]">
            <p className="font-bold text-base sm:text-lg text-[#3D2314] mb-3">No image found.</p>
            <p className="text-sm text-[#6B4E31] break-words">
              Please make sure you followed a correct shared link.
            </p>
          </div>
        )}
      </section>

      {/* Buttons */}
      <nav
        aria-label="Shared photo actions"
        className="relative z-10 w-full max-w-md flex flex-col sm:flex-row justify-center gap-3 sm:gap-5 mt-6 sm:mt-8 mb-2"
      >
        <Link
          href="/choose-layout"
          className="w-full min-h-[48px] inline-flex items-center justify-center text-center bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-2 border-[#3D2314] px-5 sm:px-6 py-3 font-bold uppercase tracking-wider shadow-[4px_4px_0_0_#3D2314] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition-all text-sm rounded-sm"
        >
          Take your own shot
        </Link>
        {imgUrl && (
          <a
            href={imgUrl}
            download="kuwadro-shared-frame.png"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[48px] inline-flex items-center justify-center text-center bg-[#FFE8D1] hover:bg-[#f5ddc5] text-[#3D2314] border-2 border-[#3D2314] px-5 sm:px-6 py-3 font-bold uppercase tracking-wider shadow-[4px_4px_0_0_#3D2314] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition-all text-sm rounded-sm"
          >
            Save image
          </a>
        )}
      </nav>
    </main>
  );
}
