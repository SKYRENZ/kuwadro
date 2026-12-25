"use client";

import React, { useEffect, useId, useRef, useState } from 'react';
import {
  INTERFACE_MODE_OPTIONS,
  type InterfaceModePreference,
} from '@/lib/interfaceMode';
import { useInterfaceMode } from '@/components/InterfaceModeProvider';

function ModeIcon({
  mode,
  className = 'w-4 h-4 shrink-0',
}: {
  mode: InterfaceModePreference;
  className?: string;
}) {
  if (mode === 'mobile') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <rect x="6" y="2" width="12" height="20" rx="2" ry="2" />
        <line x1="12" y1="18" x2="12.01" y2="18" />
      </svg>
    );
  }
  if (mode === 'desktop') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
      </svg>
    );
  }
  // Auto icon (sliders / display switch)
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
    </svg>
  );
}

export default function InterfaceModeToggle({
  className = '',
}: {
  className?: string;
}) {
  const { preference, effectiveMode, setPreference } = useInterfaceMode();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const activeLabel =
    INTERFACE_MODE_OPTIONS.find((opt) => opt.value === preference)?.label ??
    'Auto';

  return (
    <div ref={containerRef} className={`relative z-40 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Interface mode: ${activeLabel} (using ${effectiveMode} layout). Change interface mode`}
        title={`View: ${activeLabel} (${effectiveMode})`}
        className="min-h-[38px] min-w-[38px] sm:min-h-[40px] inline-flex items-center justify-center gap-1.5 px-2 sm:px-3 py-1.5 bg-[#E2D2B8] hover:bg-[#d8c4a4] text-[#3D2314] border-2 border-[#3D2314] rounded-sm shadow-[3px_3px_0_0_#3D2314] hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-[2px_2px_0_0_#3D2314] active:translate-x-[3px] active:translate-y-[3px] active:shadow-none transition-all text-xs font-black uppercase tracking-wider cursor-pointer whitespace-nowrap"
      >
        <ModeIcon mode={preference} />
        <span className="hidden sm:inline">{activeLabel}</span>
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Choose interface mode"
          className="absolute right-0 mt-2 w-56 bg-[#FFE8D1] border-[3px] border-[#3D2314] rounded-sm shadow-[6px_6px_0_0_#3D2314] p-1.5 flex flex-col gap-1 z-50"
        >
          <div className="px-2 pt-1 pb-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-[#6B4E31] border-b border-[#3D2314]/20">
            Interface Mode
          </div>

          {INTERFACE_MODE_OPTIONS.map((option) => {
            const isSelected = preference === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                onClick={() => {
                  setPreference(option.value);
                  setOpen(false);
                }}
                className={`w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 rounded-sm text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#D97732] text-[#FFE8D1] border-2 border-[#3D2314]'
                    : 'bg-transparent text-[#3D2314] hover:bg-[#E2D2B8] border-2 border-transparent'
                }`}
              >
                <ModeIcon mode={option.value} />
                <span className="flex flex-col min-w-0 flex-1">
                  <span className="text-xs font-black uppercase tracking-wider leading-tight">
                    {option.label}
                  </span>
                  <span
                    className={`text-[10px] leading-tight mt-0.5 ${
                      isSelected ? 'text-[#FFE8D1]/90' : 'text-[#6B4E31]'
                    }`}
                  >
                    {option.value === 'auto'
                      ? `${option.description} (${effectiveMode})`
                      : option.description}
                  </span>
                </span>
                {isSelected && (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-4 h-4 shrink-0"
                    aria-hidden="true"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
