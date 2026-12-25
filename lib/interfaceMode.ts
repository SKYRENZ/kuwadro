/**
 * Interface mode preference helpers.
 * Pure client-safe utilities with no React or server dependencies.
 * Preference is stored strictly in localStorage and never uploaded.
 */

export type InterfaceModePreference = 'auto' | 'mobile' | 'desktop';
export type ResolvedInterfaceMode = 'mobile' | 'desktop';

export const INTERFACE_MODE_STORAGE_KEY = 'kuwadro.interfaceMode';

export const INTERFACE_MODE_OPTIONS: ReadonlyArray<{
  value: InterfaceModePreference;
  label: string;
  description: string;
}> = [
  {
    value: 'auto',
    label: 'Auto',
    description: 'Match viewport & input type',
  },
  {
    value: 'mobile',
    label: 'Mobile',
    description: 'Camera-first compact layout',
  },
  {
    value: 'desktop',
    label: 'Desktop',
    description: 'Full photo booth workspace',
  },
];

export function isValidInterfaceMode(
  value: unknown
): value is InterfaceModePreference {
  return value === 'auto' || value === 'mobile' || value === 'desktop';
}

export function readStoredInterfaceMode(): InterfaceModePreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(INTERFACE_MODE_STORAGE_KEY);
    return isValidInterfaceMode(raw) ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

export function writeStoredInterfaceMode(mode: InterfaceModePreference): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(INTERFACE_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}

/**
 * Resolves 'auto' using viewport width and pointer capability.
 * Does not rely on user-agent strings.
 */
export function resolveAutoInterfaceMode(): ResolvedInterfaceMode {
  if (typeof window === 'undefined') return 'mobile';

  const isWide = window.matchMedia('(min-width: 1024px)').matches;
  const isTablet = window.matchMedia('(min-width: 768px)').matches;
  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;

  if (isWide) return 'desktop';
  if (isTablet && !isCoarsePointer) return 'desktop';
  return 'mobile';
}

export function resolveEffectiveInterfaceMode(
  preference: InterfaceModePreference
): ResolvedInterfaceMode {
  if (preference === 'mobile' || preference === 'desktop') {
    return preference;
  }
  return resolveAutoInterfaceMode();
}
