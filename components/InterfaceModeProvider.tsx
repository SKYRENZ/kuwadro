"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  type InterfaceModePreference,
  type ResolvedInterfaceMode,
  INTERFACE_MODE_STORAGE_KEY,
  readStoredInterfaceMode,
  resolveAutoInterfaceMode,
  resolveEffectiveInterfaceMode,
  writeStoredInterfaceMode,
} from '@/lib/interfaceMode';

interface InterfaceModeContextValue {
  /** User's explicit preference: 'auto' | 'mobile' | 'desktop' */
  preference: InterfaceModePreference;
  /** Resolved layout mode currently rendered: 'mobile' | 'desktop' */
  effectiveMode: ResolvedInterfaceMode;
  /** True once client snapshot has hydrated */
  isReady: boolean;
  /** Updates and persists the user's preference without reloading */
  setPreference: (next: InterfaceModePreference) => void;
}

const InterfaceModeContext = createContext<InterfaceModeContextValue | null>(
  null
);

const preferenceListeners = new Set<() => void>();

function notifyPreferenceListeners() {
  preferenceListeners.forEach((listener) => listener());
}

function subscribePreference(callback: () => void) {
  preferenceListeners.add(callback);
  const handleStorage = (e: StorageEvent) => {
    if (e.key === INTERFACE_MODE_STORAGE_KEY || e.key === null) {
      callback();
    }
  };
  window.addEventListener('storage', handleStorage);
  return () => {
    preferenceListeners.delete(callback);
    window.removeEventListener('storage', handleStorage);
  };
}

function subscribeAutoMode(callback: () => void) {
  const wideMq = window.matchMedia('(min-width: 1024px)');
  const tabletMq = window.matchMedia('(min-width: 768px)');
  const coarseMq = window.matchMedia('(pointer: coarse)');

  wideMq.addEventListener('change', callback);
  tabletMq.addEventListener('change', callback);
  coarseMq.addEventListener('change', callback);

  return () => {
    wideMq.removeEventListener('change', callback);
    tabletMq.removeEventListener('change', callback);
    coarseMq.removeEventListener('change', callback);
  };
}

function subscribeHydration() {
  return () => {};
}

export function InterfaceModeProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const isReady = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false
  );

  const preference = useSyncExternalStore<InterfaceModePreference>(
    subscribePreference,
    readStoredInterfaceMode,
    () => 'auto'
  );

  const autoMode = useSyncExternalStore<ResolvedInterfaceMode>(
    subscribeAutoMode,
    resolveAutoInterfaceMode,
    () => 'mobile'
  );

  const [announcement, setAnnouncement] = useState('');

  const effectiveMode: ResolvedInterfaceMode =
    preference === 'auto' ? autoMode : preference;

  // Keep <html> data attributes synchronized with resolved mode
  useEffect(() => {
    if (!isReady) return;
    document.documentElement.dataset.interfacePreference = preference;
    document.documentElement.dataset.interfaceMode = effectiveMode;
  }, [preference, effectiveMode, isReady]);

  const setPreference = useCallback((next: InterfaceModePreference) => {
    writeStoredInterfaceMode(next);
    notifyPreferenceListeners();
    const resolved = resolveEffectiveInterfaceMode(next);
    if (next === 'auto') {
      setAnnouncement(
        `Interface mode set to Auto. Currently using ${resolved} layout.`
      );
    } else {
      setAnnouncement(`Interface mode changed to ${next} layout.`);
    }
  }, []);

  const value = useMemo<InterfaceModeContextValue>(
    () => ({ preference, effectiveMode, isReady, setPreference }),
    [preference, effectiveMode, isReady, setPreference]
  );

  return (
    <InterfaceModeContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {announcement}
      </div>
    </InterfaceModeContext.Provider>
  );
}

export function useInterfaceMode(): InterfaceModeContextValue {
  const ctx = useContext(InterfaceModeContext);
  if (!ctx) {
    throw new Error(
      'useInterfaceMode must be used within an InterfaceModeProvider'
    );
  }
  return ctx;
}
