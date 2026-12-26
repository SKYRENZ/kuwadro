/**
 * Camera utility functions — separated from UI components.
 * Handles stream acquisition, device detection, frame capture, and cleanup.
 */

export type CameraFacingMode = 'user' | 'environment';

export interface CaptureFrameOptions {
  /** Mirror horizontally to match CSS-mirrored front-camera preview (default: true). */
  mirror?: boolean;
}

export const startCameraStream = async (
  videoElement: HTMLVideoElement,
  constraints?: MediaStreamConstraints
): Promise<MediaStream> => {
  const defaultConstraints: MediaStreamConstraints = {
    video: { facingMode: 'user', width: 640, height: 480 },
    ...constraints,
  };

  const stream = await navigator.mediaDevices.getUserMedia(defaultConstraints);
  videoElement.srcObject = stream;
  return stream;
};

export const captureFrame = (
  videoElement: HTMLVideoElement,
  options?: CaptureFrameOptions
): string => {
  const shouldMirror = options?.mirror ?? true;
  const canvas = document.createElement('canvas');
  canvas.width = videoElement.videoWidth;
  canvas.height = videoElement.videoHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');

  if (shouldMirror) {
    // Mirror the image horizontally to match the CSS mirror on the front camera video
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(videoElement, 0, 0, canvas.width, canvas.height);

  return canvas.toDataURL('image/png');
};

export const stopCameraStream = (stream: MediaStream | null) => {
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
  }
};

/**
 * Returns the actual facingMode reported by the active video track when available,
 * otherwise falls back to the requested facingMode.
 */
export const resolveActualFacingMode = (
  stream: MediaStream | null,
  fallback: CameraFacingMode
): CameraFacingMode => {
  const reported = stream?.getVideoTracks()[0]?.getSettings?.().facingMode;
  if (reported === 'user' || reported === 'environment') {
    return reported;
  }
  return fallback;
};

/**
 * Checks whether the device exposes more than one video input camera.
 * Note: browsers may only reveal all cameras after permission has been granted.
 */
export const detectHasMultipleCameras = async (): Promise<boolean> => {
  if (
    typeof navigator === 'undefined' ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== 'function'
  ) {
    return false;
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter((device) => device.kind === 'videoinput');
    return videoInputs.length > 1;
  } catch {
    return false;
  }
};

/**
 * Heuristic for defaulting to the back camera on touch/mobile devices.
 * Uses CSS pointer capability rather than brittle user-agent strings.
 */
export const detectIsMobileDevice = (): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return (
    window.matchMedia('(pointer: coarse)').matches &&
    window.matchMedia('(hover: none)').matches
  );
};
