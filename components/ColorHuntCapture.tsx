"use client";

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  startCameraStream,
  captureFrame,
  stopCameraStream,
  detectHasMultipleCameras,
  detectIsMobileDevice,
  resolveActualFacingMode,
  type CameraFacingMode,
} from '@/lib/camera';
import { generateSubmissionBlob } from '@/lib/print';
import {
  isOriginalOrder,
  orderedSources,
  replacePhotoKeepingCaptureOrder,
  restoreOriginalOrder,
  swapPhotos,
  type ArrangedPhoto,
} from '@/lib/photoOrder';
import PhotoArrangement from '@/components/PhotoArrangement';
import type { LayoutConfig } from '@/lib/layouts';
import type {
  GamePlayerPublic,
  GameRoomPublic,
  HuntColor,
} from '@/lib/colorHunt/types';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';
import {
  CAPTURE_TIMER_OPTIONS,
  CAPTURE_TIMER_STORAGE_KEY,
  DEFAULT_CAPTURE_TIMER,
  type CaptureTimerSeconds,
  readStoredCaptureTimer,
  writeStoredCaptureTimer,
} from '@/lib/captureSettings';

interface ColorHuntCaptureProps {
  roomCode: string;
  sessionToken: string;
  layout: LayoutConfig;
  player: GamePlayerPublic;
  color: HuntColor | null;
  onProgressChange: (filledCount: number) => void;
  onSubmitted: (room: GameRoomPublic) => void;
}

type CameraState =
  | 'IDLE'
  | 'INITIALIZING'
  | 'READY'
  | 'CAPTURING'
  | 'ERROR'
  | 'STOPPED';

function isVideoFrameReady(
  video: HTMLVideoElement | null,
  stream: MediaStream | null
): boolean {
  if (!video || !stream) return false;
  const track = stream.getVideoTracks()[0];
  if (!track || track.readyState !== 'live') return false;
  if (video.paused || video.ended) return false;
  if (video.readyState < 2) return false; // HAVE_CURRENT_DATA
  return video.videoWidth > 0 && video.videoHeight > 0;
}

const timerListeners = new Set<() => void>();
function notifyTimerListeners() {
  timerListeners.forEach((l) => l());
}
function subscribeTimer(callback: () => void) {
  timerListeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === CAPTURE_TIMER_STORAGE_KEY || e.key === null) callback();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    timerListeners.delete(callback);
    window.removeEventListener('storage', onStorage);
  };
}

export default function ColorHuntCapture({
  roomCode,
  sessionToken,
  layout,
  player,
  color,
  onProgressChange,
  onSubmitted,
}: ColorHuntCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const flashTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  const [slots, setSlots] = useState<(ArrangedPhoto | null)[]>(() =>
    Array.from({ length: layout.count }, () => null)
  );
  const [originalPhotoIds, setOriginalPhotoIds] = useState<string[]>([]);
  const [isArranging, setIsArranging] = useState(false);
  const [arrangementLocked, setArrangementLocked] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<string | null>(null);
  const [retakeSlotIndex, setRetakeSlotIndex] = useState<number | null>(null);

  const [cameraState, setCameraState] = useState<CameraState>('IDLE');
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>(() =>
    detectIsMobileDevice() ? 'environment' : 'user'
  );
  const [actualFacingMode, setActualFacingMode] = useState<CameraFacingMode>(() =>
    detectIsMobileDevice() ? 'environment' : 'user'
  );
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);
  const [confirmingSubmit, setConfirmingSubmit] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isCameraReady = cameraState === 'READY';
  const shouldMirrorPreview = actualFacingMode === 'user';

  const timerSeconds = useSyncExternalStore<CaptureTimerSeconds>(
    subscribeTimer,
    readStoredCaptureTimer,
    () => DEFAULT_CAPTURE_TIMER
  );

  const { effectiveMode } = useInterfaceMode();
  const isMobileMode = effectiveMode === 'mobile';

  const filledCount = slots.filter(Boolean).length;
  const allFilled = filledCount === layout.count;
  const isRetaking = retakeSlotIndex !== null;
  const showCamera = (!allFilled || isRetaking) && pendingPhoto === null;

  const targetSlotIndex =
    retakeSlotIndex !== null
      ? retakeSlotIndex
      : slots.findIndex((s) => s === null);

  const resetFlash = useCallback(() => {
    if (flashTimeoutRef.current !== null) {
      clearTimeout(flashTimeoutRef.current);
      flashTimeoutRef.current = null;
    }
    setIsFlashing(false);
  }, []);

  const clearTimers = useCallback(() => {
    if (countdownIntervalRef.current !== null) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (flashTimeoutRef.current !== null) {
      clearTimeout(flashTimeoutRef.current);
      flashTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  // Keep camera-count detection updated when devices connect/disconnect
  useEffect(() => {
    const refreshCameras = () => {
      void detectHasMultipleCameras().then((multiple) => {
        if (isMountedRef.current) setHasMultipleCameras(multiple);
      });
    };
    refreshCameras();
    const devices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    devices?.addEventListener?.('devicechange', refreshCameras);
    return () => {
      devices?.removeEventListener?.('devicechange', refreshCameras);
    };
  }, []);

  // Explicit camera readiness lifecycle: IDLE -> INITIALIZING -> READY -> STOPPED/ERROR
  useEffect(() => {
    let cancelled = false;
    const videoEl = videoRef.current;

    const markReadyIfUsable = () => {
      if (cancelled || !isMountedRef.current) return;
      if (isVideoFrameReady(videoRef.current, streamRef.current)) {
        setCameraState('READY');
        setCameraError(null);
      }
    };

    const detachVideoListeners = (el: HTMLVideoElement | null) => {
      if (!el) return;
      el.removeEventListener('loadedmetadata', markReadyIfUsable);
      el.removeEventListener('loadeddata', markReadyIfUsable);
      el.removeEventListener('canplay', markReadyIfUsable);
      el.removeEventListener('playing', markReadyIfUsable);
    };

    const releaseStream = () => {
      detachVideoListeners(videoRef.current ?? videoEl);
      if (streamRef.current) {
        stopCameraStream(streamRef.current);
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const init = async () => {
      if (!videoRef.current) return;
      setCameraState('INITIALIZING');
      setCameraError(null);

      try {
        let stream: MediaStream;
        let requestedMode: CameraFacingMode = facingMode;
        try {
          stream = await startCameraStream(videoRef.current, {
            video: { facingMode: { ideal: requestedMode }, width: 640, height: 480 },
          });
        } catch (firstErr) {
          const firstName = firstErr instanceof DOMException ? firstErr.name : '';
          // If requested back camera isn't available on this device, fall back to default/front
          if (
            requestedMode === 'environment' &&
            (firstName === 'OverconstrainedError' || firstName === 'NotFoundError')
          ) {
            requestedMode = 'user';
            stream = await startCameraStream(videoRef.current, {
              video: { facingMode: { ideal: 'user' }, width: 640, height: 480 },
            });
            if (!cancelled && isMountedRef.current) {
              setFacingMode('user');
            }
          } else {
            throw firstErr;
          }
        }

        if (cancelled) {
          stopCameraStream(stream);
          return;
        }
        streamRef.current = stream;

        const resolvedFacing = resolveActualFacingMode(stream, requestedMode);
        if (isMountedRef.current) {
          setActualFacingMode(resolvedFacing);
        }

        // Re-check camera count now that permission has been granted
        void detectHasMultipleCameras().then((multiple) => {
          if (!cancelled && isMountedRef.current) {
            setHasMultipleCameras(multiple);
          }
        });

        const el = videoRef.current;
        if (el) {
          el.addEventListener('loadedmetadata', markReadyIfUsable);
          el.addEventListener('loadeddata', markReadyIfUsable);
          el.addEventListener('canplay', markReadyIfUsable);
          el.addEventListener('playing', markReadyIfUsable);

          // Explicitly ensure playback starts before declaring READY
          await el.play().catch(() => {
            // Some browsers auto-start on srcObject; readiness listeners confirm
          });
          markReadyIfUsable();
        }

        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack) {
          videoTrack.onended = () => {
            if (cancelled || !isMountedRef.current) return;
            clearTimers();
            setCountdown(null);
            setIsFlashing(false);
            setCameraState('ERROR');
            setCameraError(
              'Camera disconnected. Reconnect your camera and tap Retry Camera.'
            );
          };
        }
      } catch (err) {
        if (cancelled) return;
        console.error('Color Hunt camera error:', err);
        setCameraState('ERROR');
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotReadableError' || name === 'TrackStartError') {
          setCameraError(
            'Could not start camera. Close any other tab or app using it, then retry.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError('No camera was found on this device.');
        } else {
          setCameraError(
            'Allow camera permission in your browser settings, then tap Retry Camera.'
          );
        }
      }
    };

    let initTimer: ReturnType<typeof setTimeout> | null = null;
    if (showCamera) {
      initTimer = setTimeout(() => {
        if (!cancelled) void init();
      }, 0);
    } else {
      clearTimers();
      releaseStream();
      initTimer = setTimeout(() => {
        if (!cancelled) setCameraState('STOPPED');
      }, 0);
    }

    return () => {
      cancelled = true;
      if (initTimer !== null) clearTimeout(initTimer);
      releaseStream();
    };
  }, [showCamera, cameraRetryKey, facingMode, clearTimers]);

  const doCapture = useCallback(() => {
    if (!isMountedRef.current) return;
    if (!isVideoFrameReady(videoRef.current, streamRef.current)) {
      resetFlash();
      setCountdown(null);
      setCaptureError('Camera is not ready yet. Please wait for the preview.');
      return;
    }

    try {
      setCaptureError(null);
      setCameraState('CAPTURING');
      resetFlash();
      setIsFlashing(true);

      const liveFacing = resolveActualFacingMode(streamRef.current, facingMode);
      const dataUrl = captureFrame(videoRef.current!, {
        mirror: liveFacing === 'user',
      });
      if (flashTimeoutRef.current !== null) clearTimeout(flashTimeoutRef.current);
      flashTimeoutRef.current = setTimeout(() => {
        flashTimeoutRef.current = null;
        if (isMountedRef.current) {
          setIsFlashing(false);
          setPendingPhoto(dataUrl);
        }
      }, 180);
    } catch (err) {
      console.error('Color Hunt capture failed:', err);
      resetFlash();
      setCameraState(
        isVideoFrameReady(videoRef.current, streamRef.current) ? 'READY' : 'ERROR'
      );
      setCaptureError('Failed to capture photo. Please try again.');
    }
  }, [facingMode, resetFlash]);

  const handleSwitchCamera = () => {
    if (!hasMultipleCameras || isFlashing) return;
    // Cancel any active countdown safely and disable shutter immediately
    clearTimers();
    setCountdown(null);
    setIsFlashing(false);
    setCaptureError(null);
    setCameraError(null);
    setCameraState('INITIALIZING');
    setFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
  };

  const handleCapture = useCallback(() => {
    if (
      countdownIntervalRef.current !== null ||
      pendingPhoto !== null ||
      cameraState !== 'READY' ||
      !isVideoFrameReady(videoRef.current, streamRef.current)
    ) {
      return;
    }

    if (timerSeconds === 0) {
      doCapture();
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
      if (!isVideoFrameReady(videoRef.current, streamRef.current)) {
        if (countdownIntervalRef.current !== null) {
          clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = null;
        }
        setCountdown(null);
        setCameraState('ERROR');
        setCameraError('Camera became unavailable during countdown. Tap Retry Camera.');
        return;
      }
      count -= 1;
      if (count <= 0) {
        if (countdownIntervalRef.current !== null) {
          clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = null;
        }
        setCountdown(null);
        doCapture();
      } else {
        setCountdown(count);
      }
    }, 1000);
  }, [cameraState, doCapture, pendingPhoto, timerSeconds]);

  const handleCancelCountdown = () => {
    clearTimers();
    setIsFlashing(false);
    setCountdown(null);
  };

  const handleAcceptPhoto = () => {
    if (!pendingPhoto || targetSlotIndex < 0 || isSubmitting || arrangementLocked) return;
    const result = replacePhotoKeepingCaptureOrder(
      slots,
      originalPhotoIds,
      targetSlotIndex,
      pendingPhoto
    );
    if (!result) return;
    resetFlash();
    setSlots(result.photos);
    setOriginalPhotoIds(result.originalIds);
    setPendingPhoto(null);
    setRetakeSlotIndex(null);
    onProgressChange(result.photos.filter(Boolean).length);
  };

  const handleDiscardPhoto = () => {
    // Discard temporary image — never uploaded, progress unchanged
    resetFlash();
    setPendingPhoto(null);
  };

  const handleStartSlotRetake = (index: number) => {
    if (isSubmitting || arrangementLocked || isArranging) return;
    if (!Number.isInteger(index) || index < 0 || index >= slots.length) return;
    resetFlash();
    setCaptureError(null);
    setPendingPhoto(null);
    setConfirmingSubmit(false);
    setRetakeSlotIndex(index);
  };

  const handleCancelRetake = () => {
    resetFlash();
    setPendingPhoto(null);
    setRetakeSlotIndex(null);
  };

  const handleSelectTimer = (seconds: CaptureTimerSeconds) => {
    if (countdown !== null) return;
    writeStoredCaptureTimer(seconds);
    notifyTimerListeners();
  };

  const handleConfirmSubmit = async () => {
    if (isArranging || arrangementLocked) return;
    const completed = orderedSources(slots);
    if (!completed || completed.length !== layout.count) {
      setCaptureError('Please fill every photo slot before submitting.');
      setConfirmingSubmit(false);
      return;
    }

    setIsSubmitting(true);
    setCaptureError(null);
    try {
      const blob = await generateSubmissionBlob(completed, layout.id, {
        borderColorHex: color?.hex,
      });
      const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
      const formData = new FormData();
      formData.append('file', blob, `color-hunt-${layout.id}.${ext}`);

      const res = await fetch(
        `/api/color-hunt/rooms/${encodeURIComponent(roomCode)}/submit`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${sessionToken}`,
          },
          body: formData,
        }
      );

      if (res.status === 413) {
        throw new Error('Your photo is too large. Please try again.');
      }

      const data = (await res.json().catch(() => ({}))) as {
        room?: GameRoomPublic;
        error?: string;
      };
      if (!res.ok || !data.room) {
        throw new Error(data.error || 'Your submission could not be completed.');
      }

      setConfirmingSubmit(false);
      setArrangementLocked(true);
      onSubmitted(data.room);
    } catch (err: unknown) {
      console.error('Color Hunt submit error:', err);
      const message =
        err instanceof TypeError
          ? 'Upload failed. Check your connection and retry.'
          : err instanceof Error
          ? err.message
          : 'Your submission could not be completed.';
      setCaptureError(message);
      setConfirmingSubmit(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const isVerticalStrip =
    layout.type === 'strip' && layout.orientation === 'portrait';

  return (
    <div className="w-full flex flex-col gap-3 sm:gap-4">
      {/* Player / Color / Progress Header Card */}
      <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[4px_4px_0_0_#D97732] px-3.5 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-4 h-4 sm:w-5 sm:h-5 rounded-full border-2 border-[#FFE8D1] shrink-0"
            style={{ backgroundColor: color?.hex ?? '#D97732' }}
            aria-hidden="true"
          />
          <span className="font-black uppercase truncate">{player.displayName}</span>
          <span className="text-[#FFE8D1]/50">·</span>
          <span className="font-black uppercase tracking-wider" style={{ color: color?.hex ?? '#FFE8D1' }}>
            {color?.name ?? 'Color'}
          </span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] sm:text-xs font-bold">
          <span className="uppercase text-[#FFE8D1]/70">{layout.name}</span>
          <span className="px-2 py-0.5 bg-[#D97732] text-[#FFE8D1] rounded-sm border border-[#FFE8D1]">
            {filledCount} / {layout.count}
          </span>
        </div>
      </div>

      {captureError && (
        <div
          role="alert"
          className="bg-[#3D2314] text-[#FFE8D1] border-2 border-[#D97732] px-3.5 py-2 rounded-sm text-xs sm:text-sm flex items-center justify-between gap-2"
        >
          <span>{captureError}</span>
          <button
            type="button"
            onClick={() => setCaptureError(null)}
            className="font-bold cursor-pointer"
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}

      {/* ───── STATE 1: REVIEW CAPTURED PHOTO (ADD TO LAYOUT / DISCARD) ───── */}
      {pendingPhoto !== null ? (
        <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#D97732] p-3.5 sm:p-5 flex flex-col items-center gap-4">
          <div className="w-full flex items-center justify-between gap-2 text-xs font-black uppercase tracking-wider">
            <span>
              {isRetaking
                ? `Replace Slot ${targetSlotIndex + 1}`
                : `Review Shot for Slot ${targetSlotIndex + 1}`}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-3 rounded-full border border-[#FFE8D1]"
                style={{ backgroundColor: color?.hex ?? '#D97732' }}
              />
              {color?.name}
            </span>
          </div>

          <div
            className="w-full max-w-lg aspect-[4/3] bg-[#2D1B11] border-[6px] overflow-hidden rounded-sm ring-2 ring-[#3D2314]/50"
            style={{ borderColor: color?.hex ?? '#FFE8D1' }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pendingPhoto}
              alt="Captured photo review"
              className="w-full h-full object-cover"
            />
          </div>

          <p className="text-xs text-[#FFE8D1]/75 font-serif italic text-center">
            Does this match <strong className="text-[#FFE8D1]">{color?.name ?? 'your color'}</strong>? Temporary captures stay on your device.
          </p>

          <div className="w-full max-w-lg grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleDiscardPhoto}
              className="min-h-[48px] px-4 py-2.5 bg-[#2D1B11] hover:bg-[#DC2626] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm font-black text-xs sm:text-sm uppercase tracking-wider cursor-pointer transition-colors"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleAcceptPhoto}
              className="min-h-[48px] px-4 py-2.5 bg-[#16A34A] hover:bg-[#15803D] text-white border-2 border-[#FFE8D1] rounded-sm font-black text-xs sm:text-sm uppercase tracking-wider shadow-[3px_3px_0_0_#FFE8D1] cursor-pointer transition-colors"
            >
              Add to Layout
            </button>
          </div>
        </div>
      ) : !allFilled || isRetaking ? (
        /* ───── STATE 2: LIVE CAMERA VIEW ───── */
        <div
          className={`w-full flex gap-3 sm:gap-5 ${
            isMobileMode ? 'flex-col' : 'flex-col md:flex-row md:items-start'
          }`}
        >
          {/* Desktop side progress preview */}
          {!isMobileMode && (
            <aside className="hidden md:block w-44 shrink-0 bg-[#E2D2B8] p-2.5 border-2 border-[#3D2314] shadow-[4px_4px_0_0_#3D2314] rounded-sm">
              <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#3D2314] text-center mb-2">
                Your Layout
              </div>
              <div
                className={`grid gap-1.5 p-1.5 bg-[#3D2314] ${layout.preview.gridClass} ${
                  isVerticalStrip ? 'max-w-[110px] mx-auto' : ''
                }`}
              >
                    {slots.map((slot, i) => (
                  <div
                    key={slot?.id ?? `empty-${i}`}
                    className={`relative aspect-[4/3] overflow-hidden border ${
                      i === targetSlotIndex
                        ? 'border-[#D97732] ring-2 ring-[#D97732]'
                        : 'border-[#FFE8D1]/25'
                    } bg-[#EFE6D5]/10`}
                  >
                    {slot && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={slot.src} alt={`Slot ${i + 1}`} className="w-full h-full object-cover" />
                    )}
                    <span className="absolute top-0.5 left-0.5 w-4 h-4 bg-[#3D2314]/90 text-[#FFE8D1] text-[8px] font-black flex items-center justify-center rounded-full">
                      {i + 1}
                    </span>
                  </div>
                ))}
              </div>
            </aside>
          )}

          {/* Camera Container */}
          <div className="flex-1 bg-[#3D2314] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] overflow-hidden flex flex-col">
            <div className="px-3 py-1.5 bg-[#2D1B11] text-[#FFE8D1] text-[11px] font-serif italic flex items-center justify-between gap-2">
              <span>
                {isRetaking
                  ? `Retaking slot ${targetSlotIndex + 1}`
                  : `Find something ${color?.name ?? 'matching your color'} (slot ${targetSlotIndex + 1}/${layout.count})`}
              </span>
              {isRetaking && (
                <button
                  type="button"
                  onClick={handleCancelRetake}
                  className="text-[10px] font-sans font-black uppercase text-[#D97732] cursor-pointer shrink-0"
                >
                  Cancel Retake
                </button>
              )}
            </div>

            <div className="relative w-full aspect-[4/3] max-h-[60dvh] bg-[#2D1B11] flex items-center justify-center overflow-hidden">
              {isFlashing && pendingPhoto === null && (
                <div className="absolute inset-0 z-50 bg-white animate-pulse pointer-events-none" aria-hidden="true" />
              )}

              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${
                  shouldMirrorPreview ? 'transform -scale-x-100' : ''
                } ${cameraState === 'ERROR' ? 'hidden' : 'block'}`}
              />

              {(cameraState === 'IDLE' || cameraState === 'INITIALIZING') && (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute inset-0 z-20 bg-[#2D1B11]/85 flex flex-col items-center justify-center gap-2 text-[#FFE8D1]"
                >
                  <span className="w-6 h-6 rounded-full border-2 border-[#D97732] border-t-transparent animate-spin" aria-hidden="true" />
                  <span className="text-xs sm:text-sm font-black uppercase tracking-wider">
                    Starting camera...
                  </span>
                </div>
              )}

              {cameraState === 'ERROR' && (
                <div className="p-6 text-center text-[#FFE8D1] flex flex-col items-center gap-3">
                  <p className="font-bold text-base">Camera unavailable</p>
                  <p className="text-xs text-[#FFE8D1]/70 max-w-xs">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setCameraError(null);
                      setCameraRetryKey((k) => k + 1);
                    }}
                    className="min-h-[42px] px-4 py-2 bg-[#D97732] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    Retry Camera
                  </button>
                </div>
              )}

              {countdown !== null && (
                <div className="absolute inset-0 flex items-center justify-center z-30 bg-black/40 backdrop-blur-sm pointer-events-none">
                  <span className="text-[clamp(4.5rem,22vw,10rem)] font-black text-[#FFE8D1] animate-pulse tabular-nums">
                    {countdown}
                  </span>
                </div>
              )}

              {countdown !== null && (
                <button
                  type="button"
                  onClick={handleCancelCountdown}
                  className="absolute bottom-3 right-3 z-40 px-3 py-1.5 bg-[#3D2314] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-[11px] font-black uppercase cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>

            {/* Bottom Controls */}
            <div className="px-3.5 py-3 bg-[#3D2314] border-t-2 border-[#FFE8D1]/15 flex flex-col gap-2.5">
              {/* Timer selector */}
              <div className="flex items-center justify-center gap-1 bg-[#2D1B11] border border-[#FFE8D1]/25 rounded-sm p-0.5 w-fit mx-auto">
                {CAPTURE_TIMER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={countdown !== null}
                    aria-pressed={timerSeconds === opt.value}
                    onClick={() => handleSelectTimer(opt.value)}
                    className={`min-h-[30px] px-2.5 text-[10px] sm:text-xs font-black uppercase rounded-[2px] cursor-pointer disabled:opacity-50 ${
                      timerSeconds === opt.value
                        ? 'bg-[#D97732] text-[#FFE8D1]'
                        : 'text-[#FFE8D1]/70 hover:text-[#FFE8D1]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                {/* Mini slot indicator */}
                <div className="flex items-center justify-start">
                  <div
                    className={`grid gap-0.5 p-0.5 bg-[#FFE8D1] border border-[#3D2314] rounded-[2px] ${layout.preview.gridClass} ${
                      isVerticalStrip ? 'w-[34px]' : 'w-[56px]'
                    }`}
                  >
                    {slots.map((slot, i) => (
                      <div
                        key={slot?.id ?? `empty-${i}`}
                        className={`aspect-[4/3] ${
                          slot
                            ? 'bg-[#D97732]'
                            : i === targetSlotIndex
                            ? 'bg-[#FFE8D1] animate-pulse border border-[#D97732]'
                            : 'bg-[#3D2314]/30'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {/* Shutter button — enabled only when camera is actively streaming */}
                <button
                  type="button"
                  onClick={handleCapture}
                  disabled={countdown !== null || !isCameraReady}
                  aria-label={
                    !isCameraReady
                      ? cameraState === 'ERROR'
                        ? 'Camera unavailable'
                        : 'Starting camera'
                      : 'Capture photo for review'
                  }
                  className="group cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed rounded-full"
                >
                  <div className="w-[68px] h-[68px] rounded-full bg-[#2D1B11] border-[5px] border-[#FFE8D1] shadow-[3px_3px_0_0_#D97732] flex items-center justify-center group-active:scale-95 transition-transform">
                    <div
                      className="w-[26px] h-[26px] rounded-full border-2 border-[#FFE8D1]"
                      style={{ backgroundColor: color?.hex ?? '#D97732' }}
                    />
                  </div>
                </button>

                {/* Camera switch + Progress text */}
                <div className="flex items-center justify-end gap-2">
                  {hasMultipleCameras && (
                    <button
                      type="button"
                      onClick={handleSwitchCamera}
                      disabled={cameraState === 'INITIALIZING' || isFlashing}
                      aria-label={`Switch to ${facingMode === 'user' ? 'back' : 'front'} camera`}
                      title={`Switch to ${facingMode === 'user' ? 'back' : 'front'} camera`}
                      className="min-h-[44px] min-w-[44px] px-2 bg-[#2D1B11] hover:bg-[#4b2d1c] text-[#FFE8D1] border-2 border-[#FFE8D1]/60 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-transform"
                    >
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M11 19H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
                        <path d="M13 5h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-5" />
                        <circle cx="12" cy="12" r="3" />
                        <path d="m18 22-3-3 3-3" />
                        <path d="m6 2 3 3-3 3" />
                      </svg>
                    </button>
                  )}

                  <div className="flex flex-col items-end font-mono text-xs font-bold text-[#FFE8D1]">
                    <span>
                      {filledCount} / {layout.count}
                    </span>
                    <span className="text-[9px] text-[#FFE8D1]/60 uppercase">
                      Accepted
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ───── STATE 3: COMPLETED LAYOUT (ARRANGE + SLOT RETAKE + SUBMIT) ───── */
        <div className="bg-[#3D2314] text-[#FFE8D1] border-4 border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#D97732] p-4 sm:p-6 flex flex-col items-center gap-4">
          <div className="text-center">
            <span className="inline-block px-2.5 py-0.5 mb-1.5 text-[10px] font-black uppercase tracking-[0.2em] bg-[#16A34A] text-white border border-[#FFE8D1] rounded-sm">
              Layout Complete · {layout.count}/{layout.count}
            </span>
            <h2 className="text-sm sm:text-base font-black uppercase tracking-[0.14em]">
              {layout.count > 1 ? 'Arrange Your Photos' : 'Review Your Photo'}
            </h2>
            <p className="text-xs text-[#FFE8D1]/75 font-serif italic mt-1">
              {layout.count > 1
                ? 'Drag, or select two positions, to rearrange. Retake replaces only that photo.'
                : 'Tap Retake to replace this photo before you submit.'}
            </p>
          </div>

          <div
            className={`w-full mx-auto bg-[#FFE8D1] p-2.5 sm:p-3.5 rounded-[2px] border-[8px] ring-2 ring-[#3D2314]/40 ${
              layout.type === 'strip' && layout.orientation === 'portrait'
                ? 'max-w-[280px]'
                : layout.type === 'strip'
                ? 'max-w-full'
                : 'max-w-lg'
            }`}
            style={{ borderColor: color?.hex ?? '#3D2314' }}
          >
            <PhotoArrangement
              layout={layout}
              photos={slots.filter((slot): slot is ArrangedPhoto => slot !== null)}
              variant="hunt"
              accentHex={color?.hex}
              disabled={isSubmitting || arrangementLocked}
              orderChanged={!isOriginalOrder(slots, originalPhotoIds)}
              onSwap={(fromIndex, toIndex) => {
                if (isSubmitting || arrangementLocked) return;
                setSlots((prev) => {
                  if (!prev[fromIndex] || !prev[toIndex]) return prev;
                  return swapPhotos(prev, fromIndex, toIndex);
                });
              }}
              onReset={() => {
                if (isSubmitting || arrangementLocked) return;
                setSlots((prev) => restoreOriginalOrder(prev, originalPhotoIds));
              }}
              onDragActiveChange={setIsArranging}
              onRetake={handleStartSlotRetake}
            />
          </div>

          {confirmingSubmit ? (
            <div className="w-full max-w-md bg-[#2D1B11] border-2 border-[#D97732] rounded-sm p-4 text-center flex flex-col gap-3">
              <p className="text-sm font-black uppercase tracking-wider text-[#FFE8D1]">
                Confirm Submission
              </p>
              <p className="text-xs text-[#FFE8D1]/80 font-serif italic">
                Once submitted, your completed layout is locked and shared with the room after everyone finishes.
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setConfirmingSubmit(false)}
                  className="min-h-[44px] px-4 py-2 bg-[#3D2314] text-[#FFE8D1] border-2 border-[#FFE8D1] rounded-sm text-xs font-black uppercase cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmitting || isArranging}
                  onClick={handleConfirmSubmit}
                  className="min-h-[44px] px-4 py-2 bg-[#16A34A] hover:bg-[#15803D] text-white border-2 border-[#FFE8D1] rounded-sm text-xs font-black uppercase cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Submitting...' : 'Confirm & Submit'}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={isArranging || arrangementLocked}
              onClick={() => {
                if (!isArranging) setConfirmingSubmit(true);
              }}
              className="w-full max-w-sm min-h-[50px] px-6 py-3 bg-[#16A34A] hover:bg-[#15803D] text-white border-2 border-[#FFE8D1] rounded-sm font-black text-sm uppercase tracking-widest shadow-[4px_4px_0_0_#FFE8D1] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0_0_#FFE8D1] active:translate-x-[4px] active:translate-y-[4px] active:shadow-none transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Submit Completed Layout
            </button>
          )}
        </div>
      )}
    </div>
  );
}
