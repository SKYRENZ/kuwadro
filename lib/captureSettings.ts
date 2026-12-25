/**
 * Capture timer & auto-continue preference helpers.
 * Pure client-safe utilities stored strictly in localStorage (never uploaded).
 */

export type CaptureTimerSeconds = 0 | 3 | 5 | 10;

export const CAPTURE_TIMER_OPTIONS: ReadonlyArray<{
  value: CaptureTimerSeconds;
  label: string;
}> = [
  { value: 0, label: 'OFF' },
  { value: 3, label: '3s' },
  { value: 5, label: '5s' },
  { value: 10, label: '10s' },
];

export const DEFAULT_CAPTURE_TIMER: CaptureTimerSeconds = 3;
export const DEFAULT_AUTO_CONTINUE = false;

export const CAPTURE_TIMER_STORAGE_KEY = 'kuwadro.captureTimer';
export const AUTO_CONTINUE_STORAGE_KEY = 'kuwadro.autoContinue';

/** Brief pause between consecutive shots in Auto-Continue mode (ms). */
export const AUTO_CONTINUE_GAP_MS = 650;
/** Safety pause when Timer is OFF and Auto-Continue is ON (ms). */
export const AUTO_CONTINUE_SAFETY_INTERVAL_MS = 1000;

export function isValidCaptureTimer(
  value: unknown
): value is CaptureTimerSeconds {
  return value === 0 || value === 3 || value === 5 || value === 10;
}

export function readStoredCaptureTimer(): CaptureTimerSeconds {
  if (typeof window === 'undefined') return DEFAULT_CAPTURE_TIMER;
  try {
    const raw = window.localStorage.getItem(CAPTURE_TIMER_STORAGE_KEY);
    if (raw === null) return DEFAULT_CAPTURE_TIMER;
    const parsed = Number(raw);
    return isValidCaptureTimer(parsed) ? parsed : DEFAULT_CAPTURE_TIMER;
  } catch {
    return DEFAULT_CAPTURE_TIMER;
  }
}

export function writeStoredCaptureTimer(seconds: CaptureTimerSeconds): void {
  if (typeof window === 'undefined') return;
  try {
    const safe = isValidCaptureTimer(seconds) ? seconds : DEFAULT_CAPTURE_TIMER;
    window.localStorage.setItem(CAPTURE_TIMER_STORAGE_KEY, String(safe));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}

export function readStoredAutoContinue(): boolean {
  if (typeof window === 'undefined') return DEFAULT_AUTO_CONTINUE;
  try {
    const raw = window.localStorage.getItem(AUTO_CONTINUE_STORAGE_KEY);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return DEFAULT_AUTO_CONTINUE;
  } catch {
    return DEFAULT_AUTO_CONTINUE;
  }
}

export function writeStoredAutoContinue(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_CONTINUE_STORAGE_KEY, String(enabled));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}
