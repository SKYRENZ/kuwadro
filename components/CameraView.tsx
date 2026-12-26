"use client";

import React, {
  useRef,
  useEffect,
  useState,
  useCallback,
  useSyncExternalStore,
} from 'react';
import { startCameraStream, captureFrame, stopCameraStream } from '@/lib/camera';
import { generatePrintImage, downloadImage } from '@/lib/print';
import {
  createPhotoId,
  isOriginalOrder,
  orderedSources,
  restoreOriginalOrder,
  swapPhotos,
  type ArrangedPhoto,
} from '@/lib/photoOrder';
import PhotoArrangement from '@/components/PhotoArrangement';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';
import type { LayoutConfig } from '@/lib/layouts';
import {
  AUTO_CONTINUE_GAP_MS,
  AUTO_CONTINUE_SAFETY_INTERVAL_MS,
  AUTO_CONTINUE_STORAGE_KEY,
  CAPTURE_TIMER_OPTIONS,
  CAPTURE_TIMER_STORAGE_KEY,
  DEFAULT_AUTO_CONTINUE,
  DEFAULT_CAPTURE_TIMER,
  type CaptureTimerSeconds,
  readStoredAutoContinue,
  readStoredCaptureTimer,
  writeStoredAutoContinue,
  writeStoredCaptureTimer,
} from '@/lib/captureSettings';

interface CameraViewProps {
  layout: LayoutConfig;
}

const settingsListeners = new Set<() => void>();

function notifySettingsListeners() {
  settingsListeners.forEach((l) => l());
}

function subscribeCaptureSettings(callback: () => void) {
  settingsListeners.add(callback);
  const handleStorage = (e: StorageEvent) => {
    if (
      e.key === CAPTURE_TIMER_STORAGE_KEY ||
      e.key === AUTO_CONTINUE_STORAGE_KEY ||
      e.key === null
    ) {
      callback();
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    settingsListeners.delete(callback);
    window.removeEventListener('storage', handleStorage);
  };
}

const CameraView = ({ layout }: CameraViewProps) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const isAutoSequenceRef = useRef(false);
  const capturedCountRef = useRef(0);

  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [capturedPhotos, setCapturedPhotos] = useState<ArrangedPhoto[]>([]);
  const [originalPhotoIds, setOriginalPhotoIds] = useState<string[]>([]);
  const [isArranging, setIsArranging] = useState(false);
  const [isFlashing, setIsFlashing] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isAutoRunning, setIsAutoRunning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  const timerSeconds = useSyncExternalStore<CaptureTimerSeconds>(
    subscribeCaptureSettings,
    readStoredCaptureTimer,
    () => DEFAULT_CAPTURE_TIMER
  );

  const autoContinue = useSyncExternalStore<boolean>(
    subscribeCaptureSettings,
    readStoredAutoContinue,
    () => DEFAULT_AUTO_CONTINUE
  );

  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  const capturedImages = capturedPhotos.map((photo) => photo.src);
  const isComplete = capturedPhotos.length >= layout.count;
  const isBusy = countdown !== null || isAutoRunning;

  useEffect(() => {
    capturedCountRef.current = capturedImages.length;
  }, [capturedImages.length]);

  const clearAllTimers = useCallback(() => {
    if (countdownIntervalRef.current !== null) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (autoTimeoutRef.current !== null) {
      clearTimeout(autoTimeoutRef.current);
      autoTimeoutRef.current = null;
    }
    if (flashTimeoutRef.current !== null) {
      clearTimeout(flashTimeoutRef.current);
      flashTimeoutRef.current = null;
    }
  }, []);

  const cancelSequence = useCallback(() => {
    isAutoSequenceRef.current = false;
    clearAllTimers();
    setCountdown(null);
    setIsAutoRunning(false);
    setIsFlashing(false);
  }, [clearAllTimers]);

  // Track mount lifecycle and clean up all timers on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      isAutoSequenceRef.current = false;
      clearAllTimers();
    };
  }, [clearAllTimers]);

  // Boot camera on mount or when retaking; stop on completion or unmount
  useEffect(() => {
    let cancelled = false;

    const releaseStream = () => {
      if (streamRef.current) {
        stopCameraStream(streamRef.current);
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const init = async () => {
      try {
        if (!videoRef.current) return;
        const stream = await startCameraStream(videoRef.current);
        if (cancelled) {
          stopCameraStream(stream);
          return;
        }
        streamRef.current = stream;
        setHasPermission(true);
        setCameraError(null);

        // Monitor unexpected camera disconnect
        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack) {
          videoTrack.onended = () => {
            if (cancelled || !isMountedRef.current) return;
            cancelSequence();
            setHasPermission(false);
            setCameraError(
              'Camera disconnected. Reconnect your camera and refresh the page.'
            );
          };
        }
      } catch (err) {
        if (cancelled) return;
        console.error('Camera access error:', err);
        setHasPermission(false);
        const errorName = err instanceof DOMException ? err.name : '';
        if (errorName === 'NotReadableError' || errorName === 'TrackStartError') {
          setCameraError(
            'Could not start your camera. Close any other tab or app using it, then refresh.'
          );
        } else if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
          setCameraError('No camera was found on this device.');
        } else if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
          setCameraError(
            'Allow camera permission in your browser settings and refresh the page to begin.'
          );
        } else {
          setCameraError(
            'Unable to access the camera. Check your device settings and refresh the page.'
          );
        }
      }
    };

    if (!isComplete) {
      init();
    } else {
      isAutoSequenceRef.current = false;
      clearAllTimers();
      releaseStream();
    }

    return () => {
      cancelled = true;
      releaseStream();
    };
  }, [isComplete, cancelSequence, clearAllTimers]);

  const handleSelectTimer = useCallback((seconds: CaptureTimerSeconds) => {
    if (countdownIntervalRef.current !== null || isAutoSequenceRef.current) return;
    writeStoredCaptureTimer(seconds);
    notifySettingsListeners();
  }, []);

  const handleToggleAutoContinue = useCallback(() => {
    if (countdownIntervalRef.current !== null || isAutoSequenceRef.current) return;
    writeStoredAutoContinue(!autoContinue);
    notifySettingsListeners();
  }, [autoContinue]);

  const captureSingleShot = useCallback((): boolean => {
    if (!isMountedRef.current || !videoRef.current) return false;
    try {
      setActionError(null);
      setIsFlashing(true);
      if (flashTimeoutRef.current !== null) {
        clearTimeout(flashTimeoutRef.current);
      }
      flashTimeoutRef.current = setTimeout(() => {
        if (isMountedRef.current) setIsFlashing(false);
        flashTimeoutRef.current = null;
      }, 400);

      const dataUrl = captureFrame(videoRef.current);
      const photo = { id: createPhotoId(), src: dataUrl };
      capturedCountRef.current += 1;
      setCapturedPhotos((prev) => [...prev, photo]);
      setOriginalPhotoIds((prev) => [...prev, photo.id]);
      return true;
    } catch (err) {
      console.error('Failed to capture frame:', err);
      setActionError('Failed to capture photo. Please try again.');
      cancelSequence();
      return false;
    }
  }, [cancelSequence]);

  // Ref holds self-recursive runner so hooks stay clean and ESLint-compliant
  const runShotRef = useRef<() => void>(() => {});

  useEffect(() => {
    runShotRef.current = () => {
      if (!isMountedRef.current || capturedCountRef.current >= layout.count) {
        isAutoSequenceRef.current = false;
        setIsAutoRunning(false);
        setCountdown(null);
        return;
      }

      const afterCapture = () => {
        const ok = captureSingleShot();
        if (!ok || !isMountedRef.current) return;

        const remaining = layout.count - capturedCountRef.current;
        if (remaining > 0 && isAutoSequenceRef.current) {
          const delay =
            timerSeconds === 0
              ? AUTO_CONTINUE_SAFETY_INTERVAL_MS
              : AUTO_CONTINUE_GAP_MS;
          autoTimeoutRef.current = setTimeout(() => {
            autoTimeoutRef.current = null;
            runShotRef.current();
          }, delay);
        } else {
          isAutoSequenceRef.current = false;
          setIsAutoRunning(false);
        }
      };

      if (timerSeconds === 0) {
        afterCapture();
        return;
      }

      let count = timerSeconds;
      setCountdown(count);

      countdownIntervalRef.current = setInterval(() => {
        if (!isMountedRef.current) {
          if (countdownIntervalRef.current !== null) {
            clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
          }
          return;
        }
        count -= 1;
        if (count <= 0) {
          if (countdownIntervalRef.current !== null) {
            clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
          }
          setCountdown(null);
          afterCapture();
        } else {
          setCountdown(count);
        }
      }, 1000);
    };
  }, [captureSingleShot, layout.count, timerSeconds]);

  const handleCapture = useCallback(() => {
    if (
      countdownIntervalRef.current !== null ||
      autoTimeoutRef.current !== null ||
      isComplete ||
      hasPermission !== true
    ) {
      return;
    }

    setActionError(null);
    if (autoContinue && layout.count - capturedCountRef.current > 1) {
      isAutoSequenceRef.current = true;
      setIsAutoRunning(true);
    } else {
      isAutoSequenceRef.current = false;
      setIsAutoRunning(false);
    }

    runShotRef.current();
  }, [autoContinue, hasPermission, isComplete, layout.count]);

  const handleRetake = () => {
    cancelSequence();
    setActionError(null);
    capturedCountRef.current = 0;
    setCapturedPhotos([]);
    setOriginalPhotoIds([]);
    setIsArranging(false);
  };

  const handleSwapPhotos = (fromIndex: number, toIndex: number) => {
    setCapturedPhotos((prev) => {
      if (!prev[fromIndex] || !prev[toIndex]) return prev;
      return swapPhotos(prev, fromIndex, toIndex);
    });
  };

  const handleResetOrder = () => {
    setCapturedPhotos((prev) => restoreOriginalOrder(prev, originalPhotoIds));
  };

  const handleDownload = async () => {
    if (isArranging) return;
    const sources = orderedSources(capturedPhotos);
    if (!sources) {
      setActionError('The layout is missing a photo, so it cannot be saved.');
      return;
    }

    setIsSaving(true);
    setActionError(null);
    try {
      const compositeUrl = await generatePrintImage(sources, layout.id);
      downloadImage(compositeUrl, `kuwadro-${layout.id}-${Date.now()}.png`);
    } catch (err) {
      console.error('Failed to generate print:', err);
      setActionError('Something went wrong while composing or saving your photo.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleShare = async () => {
    if (isArranging) return;
    const sources = orderedSources(capturedPhotos);
    if (!sources) {
      setActionError('The layout is missing a photo, so it cannot be shared.');
      return;
    }
    setIsSharing(true);
    setActionError(null);

    try {
      const compositeUrl = await generatePrintImage(sources, layout.id);

      const uploadRes = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: compositeUrl }),
      });

      if (!uploadRes.ok) {
        const errData = (await uploadRes.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errData.error || 'Failed to upload photo for sharing.');
      }

      const uploadData = (await uploadRes.json()) as { url: string };
      const cloudinaryUrl = uploadData.url;

      let baseUrl =
        typeof window !== 'undefined'
          ? window.location.origin
          : 'https://kuwadro.vercel.app';
      if (baseUrl.includes('localhost') || baseUrl.includes('127.0.0.1')) {
        baseUrl = 'https://kuwadro.vercel.app';
      }

      const shareLandingUrl = `${baseUrl}/share?img=${encodeURIComponent(
        cloudinaryUrl
      )}`;
      const fbShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
        shareLandingUrl
      )}`;

      window.open(
        fbShareUrl,
        '_blank',
        'noopener,noreferrer,width=600,height=400'
      );
    } catch (err: unknown) {
      console.error('Sharing failed:', err);
      const message =
        err instanceof Error
          ? err.message
          : 'Something went wrong while uploading your photo.';
      setActionError(message);
    } finally {
      setIsSharing(false);
    }
  };

  const renderLayoutOverlay = (
    images: (string | null)[],
    mode: 'full' | 'sidebar' | 'mini' = 'full'
  ) => {
    const isMini = mode === 'mini';
    const isSidebar = mode === 'sidebar';
    const isStrip = layout.type === 'strip';

    return (
      <div
        className={`grid w-full bg-[#3D2314] ${layout.preview.gridClass} ${
          isMini
            ? 'gap-0.5 p-0.5'
            : isSidebar
            ? 'gap-1.5 p-1.5'
            : isStrip
            ? 'gap-2 sm:gap-2.5 p-2 sm:p-2.5'
            : 'gap-2 sm:gap-3 p-2.5 sm:p-4'
        }`}
      >
        {Array.from({ length: layout.count }).map((_, i) => (
          <div
            key={i}
            className={`relative aspect-[4/3] bg-[#EFE6D5]/10 overflow-hidden flex items-center justify-center ${
              isMini
                ? 'border border-[#EFE6D5]/25'
                : 'border border-[#EFE6D5]/25 sm:border-2'
            }`}
          >
            {images[i] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={images[i]!}
                alt={`Shot ${i + 1}`}
                className="w-full h-full object-cover"
              />
            ) : (isSidebar || isMini) && i === capturedImages.length ? (
              <div className="absolute inset-0 bg-[#D97732]/35 animate-pulse flex items-center justify-center">
                {!isMini && (
                  <span className="text-[#FFE8D1] font-bold text-[10px] tracking-wider uppercase text-center leading-tight">
                    Next
                  </span>
                )}
              </div>
            ) : (
              !isMini && (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`${
                    isSidebar ? 'w-3.5 h-3.5' : 'w-6 h-6 sm:w-8 sm:h-8'
                  } opacity-25 text-[#FFE8D1]`}
                  aria-hidden="true"
                >
                  <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                  <circle cx="9" cy="9" r="2" />
                  <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                </svg>
              )
            )}

            {!isMini && (
              <div
                className={`absolute top-1 left-1 sm:top-1.5 sm:left-1.5 ${
                  isSidebar
                    ? 'w-4 h-4 text-[8px]'
                    : 'w-5 h-5 sm:w-6 sm:h-6 text-[9px] sm:text-[10px]'
                } bg-[#3D2314]/90 text-[#FFE8D1] font-black flex items-center justify-center rounded-full border border-[#FFE8D1]/35`}
              >
                {i + 1}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  const renderTimerControls = (compact: boolean) => (
    <div
      className={`flex items-center justify-between gap-2 ${
        compact ? 'flex-wrap' : 'flex-wrap justify-center'
      }`}
      role="group"
      aria-label="Capture timer and auto-continue settings"
    >
      {/* Timer pills */}
      <div className="inline-flex items-center bg-[#2D1B11] border-2 border-[#FFE8D1]/25 rounded-sm p-0.5 gap-0.5">
        <span className="sr-only">Countdown timer</span>
        {CAPTURE_TIMER_OPTIONS.map((opt) => {
          const active = timerSeconds === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={isBusy}
              aria-pressed={active}
              onClick={() => handleSelectTimer(opt.value)}
              className={`min-h-[30px] sm:min-h-[34px] px-2 sm:px-2.5 text-[10px] sm:text-xs font-black uppercase tracking-wider rounded-[2px] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                active
                  ? 'bg-[#D97732] text-[#FFE8D1]'
                  : 'bg-transparent text-[#FFE8D1]/70 hover:text-[#FFE8D1] hover:bg-[#3D2314]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Auto-Continue toggle (only meaningful for multi-shot layouts) */}
      {layout.count > 1 && (
        <button
          type="button"
          disabled={isBusy}
          aria-pressed={autoContinue}
          onClick={handleToggleAutoContinue}
          className={`min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3 text-[10px] sm:text-xs font-black uppercase tracking-wider rounded-sm border-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 whitespace-nowrap ${
            autoContinue
              ? 'bg-[#D97732] text-[#FFE8D1] border-[#FFE8D1]'
              : 'bg-[#2D1B11] text-[#FFE8D1]/80 border-[#FFE8D1]/25 hover:border-[#FFE8D1]/50'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              autoContinue ? 'bg-[#FFE8D1]' : 'bg-[#FFE8D1]/30'
            }`}
            aria-hidden="true"
          />
          Auto
        </button>
      )}
    </div>
  );

  const isVerticalStrip =
    layout.type === 'strip' && layout.orientation === 'portrait';

  return (
    <div
      className={`w-full mx-auto flex flex-col ${
        isMobileMode ? 'flex-1 md:flex-none md:max-w-md' : 'max-w-6xl'
      }`}
    >
      {/* Inline error feedback */}
      {actionError && (
        <div
          role="alert"
          className="mx-3 sm:mx-auto mb-3 max-w-2xl bg-[#3D2314] text-[#FFE8D1] border-2 border-[#D97732] px-4 py-2.5 rounded-sm text-xs sm:text-sm flex items-center justify-between gap-3"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss error"
            className="text-[#FFE8D1]/80 hover:text-[#FFE8D1] font-bold px-1.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {!isComplete ? (
        /* ───── LIVE CAPTURE: Single shared <video> tree across Mobile & Desktop modes ───── */
        <div
          className={`w-full ${
            isMobileMode
              ? 'flex-1 flex flex-col md:flex-none'
              : 'flex flex-row items-start justify-center gap-2 sm:gap-5 lg:gap-8'
          }`}
        >
          {/* DESKTOP SIDEBAR ("Your Frame") */}
          <aside
            aria-label="Your Frame progress preview"
            className={
              isMobileMode
                ? 'hidden'
                : 'block w-24 sm:w-40 md:w-44 lg:w-52 shrink-0'
            }
          >
            <div className="bg-[#E2D2B8] p-1.5 sm:p-2.5 border-2 border-[#3D2314] shadow-[3px_3px_0px_0px_#3D2314] sm:shadow-[5px_5px_0px_0px_#3D2314] rounded-sm sm:-rotate-1">
              <div className="text-[8px] sm:text-[10px] font-black text-[#3D2314] uppercase tracking-[0.15em] sm:tracking-[0.2em] mb-1.5 sm:mb-2 opacity-85 text-center truncate">
                Your Frame
              </div>
              <div
                className={`mx-auto ${
                  isVerticalStrip ? 'max-w-[72px] sm:max-w-[110px] lg:max-w-[125px]' : 'w-full'
                }`}
              >
                {renderLayoutOverlay(capturedImages, 'sidebar')}
              </div>
              <div className="mt-1.5 sm:mt-2 text-[9px] sm:text-[10px] font-mono text-[#6B4E31] text-center">
                {capturedImages.length} / {layout.count}
              </div>
            </div>
          </aside>

          {/* CAMERA MODULE: Single mounted viewfinder + adaptive controls */}
          <div
            className={`w-full bg-[#3D2314] overflow-hidden flex flex-col ${
              isMobileMode
                ? 'flex-1 md:flex-none border-t-4 border-[#3D2314] md:border-[6px] md:rounded-sm md:shadow-[12px_12px_0px_0px_#3D2314]'
                : 'flex-1 min-w-0 max-w-3xl border-[3px] sm:border-[6px] border-[#3D2314] rounded-sm shadow-[6px_6px_0px_0px_#3D2314] sm:shadow-[14px_14px_0px_0px_#3D2314]'
            }`}
          >
            {/* VIEWFINDER — single persistent <video> element */}
            <div
              className={`relative w-full flex items-center justify-center overflow-hidden bg-[#2D1B11] ${
                isMobileMode
                  ? 'flex-1 min-h-[240px] sm:min-h-[320px] md:flex-none md:aspect-[4/3] md:max-h-[58dvh]'
                  : 'aspect-[4/3] max-h-[62dvh]'
              }`}
            >
              {/* Flash overlay */}
              {isFlashing && (
                <div
                  className="absolute inset-0 z-50 bg-white animate-pulse pointer-events-none"
                  aria-hidden="true"
                />
              )}

              {/* Persistent video stream */}
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover transform -scale-x-100 ${
                  hasPermission === false ? 'hidden' : 'block'
                }`}
              />

              {/* Permission / hardware error overlay */}
              {hasPermission === false && (
                <div className="p-5 sm:p-8 flex flex-col items-center justify-center gap-2.5 sm:gap-3 text-center text-[#FFE8D1]">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="44"
                    height="44"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="text-[#D97732] w-10 h-10 sm:w-12 sm:h-12"
                    aria-hidden="true"
                  >
                    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                    <line x1="2" y1="2" x2="22" y2="22" />
                  </svg>
                  <p className="font-bold text-sm sm:text-lg max-w-sm">
                    {cameraError
                      ? 'Camera unavailable'
                      : 'Please grant camera access to use the photo booth.'}
                  </p>
                  <p className="text-[11px] sm:text-sm text-[#FFE8D1]/70 max-w-xs">
                    {cameraError ??
                      'Allow camera permission in your browser settings and refresh the page to begin.'}
                  </p>
                </div>
              )}

              {/* Countdown overlay */}
              {countdown !== null && (
                <div
                  className="absolute inset-0 flex items-center justify-center z-30 bg-black/40 backdrop-blur-sm pointer-events-none"
                  aria-live="assertive"
                >
                  <span
                    className="text-[clamp(4.5rem,24vw,11rem)] font-black text-[#FFE8D1] drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)] animate-pulse leading-none tabular-nums"
                    style={{ fontFamily: 'ui-serif, Georgia, serif' }}
                  >
                    {countdown}
                  </span>
                </div>
              )}

              {/* Minimal viewfinder reticle */}
              {hasPermission !== false && (
                <>
                  <div
                    className="absolute inset-0 pointer-events-none border-[4px] sm:border-[8px] border-[#3D2314]/15 z-10"
                    aria-hidden="true"
                  />
                  <div
                    className="absolute inset-0 pointer-events-none flex items-center justify-center opacity-50 z-10"
                    aria-hidden="true"
                  >
                    <div
                      className={`w-10 h-10 sm:w-16 sm:h-16 border-2 rounded-full transition-all duration-300 ${
                        countdown !== null
                          ? 'border-[#D97732] scale-125'
                          : 'border-[#FFE8D1]/80'
                      }`}
                    />
                  </div>
                </>
              )}

              {/* Top-left active auto badge */}
              {isAutoRunning && (
                <div className="absolute top-2 left-2 sm:top-3 sm:left-3 bg-[#3D2314]/90 text-[#FFE8D1] px-2 py-0.5 sm:py-1 rounded-sm text-[9px] sm:text-[10px] font-black tracking-widest border-2 border-[#D97732] uppercase z-20 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#D97732] animate-pulse" aria-hidden="true" />
                  AUTO
                </div>
              )}

              {/* Top-right REC badge */}
              <div className="absolute top-2 right-2 sm:top-3 sm:right-3 bg-[#D97732] text-[#FFE8D1] px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-sm text-[9px] sm:text-[11px] font-black tracking-widest border-2 border-[#3D2314] uppercase shadow-[1px_1px_0px_0px_#3D2314] flex items-center gap-1 sm:gap-1.5 z-10">
                <span
                  className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-red-600 animate-pulse shadow-[0_0_6px_1px_rgba(220,38,38,0.8)]"
                  aria-hidden="true"
                />
                SHOT {Math.min(capturedImages.length + 1, layout.count)} /{' '}
                {layout.count}
              </div>

              {/* Cancel button overlay when countdown or auto sequence is active */}
              {isBusy && (
                <button
                  type="button"
                  onClick={cancelSequence}
                  className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 z-40 min-h-[38px] px-3 py-1.5 bg-[#3D2314]/95 hover:bg-[#2D1B11] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-[11px] font-black uppercase tracking-wider cursor-pointer"
                >
                  Cancel
                </button>
              )}

              {/* Desktop Mode shutter button anchored inside viewfinder */}
              {!isMobileMode && (
                <button
                  type="button"
                  onClick={handleCapture}
                  disabled={isBusy || hasPermission !== true}
                  aria-label={
                    countdown !== null
                      ? `Capturing in ${countdown}`
                      : timerSeconds === 0
                      ? 'Take Photo immediately'
                      : `Take Photo with ${timerSeconds}-second timer`
                  }
                  title="Take Photo"
                  className="absolute bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 z-20 group cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed rounded-full focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#FFE8D1]"
                >
                  <div className="w-14 h-14 sm:w-[76px] sm:h-[76px] lg:w-[84px] lg:h-[84px] rounded-full bg-[#3D2314]/95 border-[4px] sm:border-[6px] border-[#FFE8D1] shadow-[3px_3px_0px_0px_#D97732] sm:shadow-[4px_4px_0px_0px_#D97732] flex items-center justify-center transition-transform group-hover:scale-105 group-active:scale-95">
                    <div className="w-6 h-6 sm:w-[30px] sm:h-[30px] lg:w-[34px] lg:h-[34px] bg-[#D97732] rounded-full border-2 border-[#FFE8D1]" />
                  </div>
                </button>
              )}
            </div>

            {/* DESKTOP TIMER / AUTO BAR below viewfinder */}
            {!isMobileMode && (
              <div className="w-full bg-[#3D2314] border-t-2 border-[#FFE8D1]/15 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3 flex-wrap">
                <span className="hidden sm:inline text-[10px] font-black uppercase tracking-[0.18em] text-[#FFE8D1]/70">
                  Timer {timerSeconds === 0 ? 'OFF' : `${timerSeconds}s`}
                  {layout.count > 1 && autoContinue ? ' · Auto-Continue' : ''}
                </span>
                {renderTimerControls(false)}
              </div>
            )}

            {/* ───── MOBILE MODE BOTTOM CAMERA CONTROL DECK (safe-area aware) ───── */}
            {isMobileMode && (
              <div className="w-full bg-[#3D2314] border-t-2 border-[#FFE8D1]/15 px-3.5 pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] flex flex-col gap-2.5">
                {/* Compact timer & auto-continue strip */}
                {renderTimerControls(true)}

                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  {/* Left: Compact live frame/strip thumbnail */}
                  <div className="flex items-center justify-start">
                    <div
                      aria-label={`Frame preview: ${capturedImages.length} of ${layout.count} captured`}
                      className={`${
                        isVerticalStrip ? 'w-[38px] sm:w-[44px]' : 'w-[64px] sm:w-[72px]'
                      } bg-[#FFE8D1] p-0.5 border-2 border-[#3D2314] shadow-[2px_2px_0_0_#D97732] rounded-[2px] shrink-0`}
                    >
                      {renderLayoutOverlay(capturedImages, 'mini')}
                    </div>
                  </div>

                  {/* Center: Tactile retro circular shutter button */}
                  <button
                    type="button"
                    onClick={handleCapture}
                    disabled={isBusy || hasPermission !== true}
                    aria-label={
                      countdown !== null
                        ? `Capturing in ${countdown}`
                        : timerSeconds === 0
                        ? 'Take Photo immediately'
                        : `Take Photo with ${timerSeconds}-second timer`
                    }
                    title="Take Photo"
                    className="group cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed rounded-full focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-[#FFE8D1]"
                  >
                    <div className="w-[70px] h-[70px] rounded-full bg-[#2D1B11] border-[5px] border-[#FFE8D1] shadow-[3px_3px_0px_0px_#D97732] flex items-center justify-center transition-transform group-active:scale-95">
                      <div className="w-[28px] h-[28px] bg-[#D97732] rounded-full border-2 border-[#FFE8D1]" />
                    </div>
                  </button>

                  {/* Right: Capture progress indicator */}
                  <div
                    className="flex flex-col items-end justify-center gap-1.5"
                    aria-live="polite"
                  >
                    <span className="text-[11px] font-mono font-bold text-[#FFE8D1] tracking-wider">
                      {capturedImages.length} / {layout.count}
                    </span>
                    <div className="flex items-center gap-1" aria-hidden="true">
                      {Array.from({ length: layout.count }).map((_, i) => (
                        <span
                          key={i}
                          className={`w-2 h-2 rounded-full border transition-colors ${
                            i < capturedImages.length
                              ? 'bg-[#D97732] border-[#FFE8D1]'
                              : i === capturedImages.length
                              ? 'bg-[#FFE8D1]/50 border-[#FFE8D1] animate-pulse'
                              : 'bg-transparent border-[#FFE8D1]/40'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* ───── FINAL PHOTO EXPERIENCE ───── */
        <div
          className={`w-full mx-auto px-3 sm:px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col items-center ${
            isMobileMode ? 'max-w-md' : 'max-w-3xl'
          }`}
        >
          <div className="w-full bg-[#3D2314] border-4 sm:border-[6px] border-[#3D2314] rounded-sm shadow-[6px_6px_0px_0px_#3D2314] sm:shadow-[12px_12px_0px_0px_#3D2314] overflow-hidden p-3 sm:p-5 flex flex-col items-center gap-4 sm:gap-5">
            {layout.count > 1 && (
              <div className="text-center">
                <h2 className="text-[#FFE8D1] font-black uppercase tracking-[0.16em] text-sm sm:text-base">
                  Arrange Your Photos
                </h2>
              </div>
            )}

            {/* Retro Polaroid / Strip Print Preview (full composition visible) */}
            <div
              className={`w-full mx-auto bg-[#FFE8D1] p-2.5 sm:p-3.5 shadow-2xl rounded-[2px] ${
                isVerticalStrip
                  ? 'max-w-[260px] sm:max-w-[300px] border-2 border-[#3D2314]'
                  : layout.type === 'strip' && layout.orientation === 'landscape'
                  ? 'max-w-full border-2 border-[#3D2314]'
                  : isMobileMode
                  ? 'max-w-sm'
                  : 'max-w-lg'
              }`}
            >
              <PhotoArrangement
                layout={layout}
                photos={capturedPhotos}
                variant="booth"
                disabled={isSaving || isSharing}
                orderChanged={!isOriginalOrder(capturedPhotos, originalPhotoIds)}
                onSwap={handleSwapPhotos}
                onReset={handleResetOrder}
                onDragActiveChange={setIsArranging}
              />
              {/* Branding in normal flow so it never clips */}
              <div className="mt-2.5 sm:mt-3 flex justify-between items-end gap-2 px-1">
                <div className="flex flex-col min-w-0">
                  <span className="text-[#3D2314] font-black text-base sm:text-xl tracking-tighter italic uppercase leading-none">
                    Kuwadro
                  </span>
                  <span className="text-[#3D2314]/60 font-mono text-[8px] sm:text-[9px] mt-1 truncate">
                    kuwadro.vercel.app
                  </span>
                </div>
                <span className="text-[#3D2314]/50 font-mono text-[9px] sm:text-[10px] shrink-0">
                  {new Date().toLocaleDateString()}
                </span>
              </div>
            </div>

            {/* Action buttons — stacked in Mobile Mode, horizontal in Desktop Mode */}
            <div
              className={`w-full flex justify-center pt-1 pb-1 ${
                isMobileMode
                  ? 'flex-col items-stretch gap-2.5'
                  : 'flex-row flex-wrap items-center gap-3 sm:gap-4'
              }`}
            >
              <button
                type="button"
                onClick={handleRetake}
                className={`${
                  isMobileMode ? 'w-full' : 'flex-1 sm:flex-none'
                } min-h-[46px] sm:min-h-[48px] bg-[#D97732] hover:bg-[#c96622] text-[#FFE8D1] border-2 border-[#FFE8D1] px-4 sm:px-7 py-2.5 sm:py-3 font-bold uppercase tracking-wider shadow-[4px_4px_0_0_#FFE8D1] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#FFE8D1] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition-all text-xs sm:text-base text-center rounded-sm cursor-pointer whitespace-nowrap`}
              >
                Session Retake
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={isSaving || isSharing || isArranging}
                className={`${
                  isMobileMode ? 'w-full' : 'flex-1 sm:flex-none'
                } min-h-[46px] sm:min-h-[48px] bg-[#FFE8D1] hover:bg-[#f5ddc5] text-[#3D2314] border-2 border-[#3D2314] px-4 sm:px-7 py-2.5 sm:py-3 font-bold uppercase tracking-wider shadow-[4px_4px_0_0_#D97732] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#D97732] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition-all text-xs sm:text-base disabled:opacity-50 disabled:cursor-not-allowed text-center rounded-sm cursor-pointer whitespace-nowrap`}
              >
                {isSaving ? 'Processing...' : 'Save to Device'}
              </button>
              <button
                type="button"
                onClick={handleShare}
                disabled={isSharing || isSaving || isArranging}
                className={`${
                  isMobileMode ? 'w-full' : 'flex-1 sm:flex-none'
                } min-h-[46px] sm:min-h-[48px] bg-[#1877F2] hover:bg-[#166fe5] text-[#FFE8D1] border-2 border-[#FFE8D1] px-4 sm:px-7 py-2.5 sm:py-3 font-bold uppercase tracking-wider shadow-[4px_4px_0_0_#FFE8D1] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#FFE8D1] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition-all text-xs sm:text-base inline-flex items-center justify-center gap-2 text-center disabled:opacity-55 disabled:cursor-not-allowed rounded-sm cursor-pointer whitespace-nowrap`}
              >
                <svg
                  className="w-4 h-4 sm:w-5 sm:h-5 fill-current shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                </svg>
                {isSharing ? 'Sharing...' : 'Share'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CameraView;
