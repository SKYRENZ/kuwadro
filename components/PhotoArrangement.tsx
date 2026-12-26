'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { LayoutConfig } from '@/lib/layouts';
import type { ArrangedPhoto } from '@/lib/photoOrder';

const LONG_PRESS_MS = 320;
const TOUCH_SCROLL_CANCEL_PX = 10;
const MOUSE_DRAG_PX = 6;

interface PhotoArrangementProps {
  layout: LayoutConfig;
  photos: readonly ArrangedPhoto[];
  disabled?: boolean;
  orderChanged: boolean;
  onSwap: (fromIndex: number, toIndex: number) => void;
  onReset: () => void;
  onDragActiveChange?: (active: boolean) => void;
  onRetake?: (index: number) => void;
  variant?: 'booth' | 'hunt';
  accentHex?: string;
}

interface LiveDrag {
  fromIndex: number;
  overIndex: number | null;
  x: number;
  y: number;
  width: number;
}

interface PointerDrag {
  pointerId: number;
  pointerType: string;
  fromIndex: number;
  startX: number;
  startY: number;
  activated: boolean;
}

function neighborIndex(
  index: number,
  key: string,
  cols: number,
  count: number
): number {
  const col = index % cols;
  const row = Math.floor(index / cols);
  let nextCol = col;
  let nextRow = row;

  if (key === 'ArrowRight') nextCol += 1;
  if (key === 'ArrowLeft') nextCol -= 1;
  if (key === 'ArrowDown') nextRow += 1;
  if (key === 'ArrowUp') nextRow -= 1;

  const maxRow = Math.ceil(count / cols) - 1;
  if (nextCol < 0 || nextCol >= cols || nextRow < 0 || nextRow > maxRow) return index;
  const next = nextRow * cols + nextCol;
  if (next < 0 || next >= count) return index;
  return next;
}

export default function PhotoArrangement({
  layout,
  photos,
  disabled = false,
  orderChanged,
  onSwap,
  onReset,
  onDragActiveChange,
  onRetake,
  variant = 'booth',
  accentHex,
}: PhotoArrangementProps) {
  const canRearrange = !disabled && photos.length > 1;
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [drag, setDrag] = useState<LiveDrag | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const dragRef = useRef<PointerDrag | null>(null);
  const longPressRef = useRef<number | null>(null);
  const touchBlockRef = useRef<((event: TouchEvent) => void) | null>(null);
  const detachPointerRef = useRef<(() => void) | null>(null);
  const slotRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const suppressClickRef = useRef(false);
  const dragActiveRef = useRef(false);
  const disabledRef = useRef(disabled);
  const onSwapRef = useRef(onSwap);
  const onDragActiveChangeRef = useRef(onDragActiveChange);

  useEffect(() => {
    disabledRef.current = disabled;
    onSwapRef.current = onSwap;
    onDragActiveChangeRef.current = onDragActiveChange;
  }, [disabled, onSwap, onDragActiveChange]);

  const clearLongPress = () => {
    if (longPressRef.current !== null) {
      window.clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  };

  const setDragActive = (active: boolean) => {
    if (dragActiveRef.current === active) return;
    dragActiveRef.current = active;
    onDragActiveChangeRef.current?.(active);
  };

  const detachTouchBlock = () => {
    if (!touchBlockRef.current) return;
    document.removeEventListener('touchmove', touchBlockRef.current);
    touchBlockRef.current = null;
  };

  useEffect(() => {
    return () => {
      clearLongPress();
      detachTouchBlock();
      detachPointerRef.current?.();
      if (dragActiveRef.current) onDragActiveChangeRef.current?.(false);
    };
  }, []);

  const findSlotIndex = (x: number, y: number): number | null => {
    const el = document.elementFromPoint(x, y);
    const slot = el?.closest('[data-arrange-slot]');
    if (!slot) return null;
    const value = Number(slot.getAttribute('data-arrange-slot'));
    if (!Number.isInteger(value) || value < 0 || value >= photos.length) return null;
    return value;
  };

  const commitSwap = (fromIndex: number, toIndex: number) => {
    if (disabledRef.current || fromIndex === toIndex) return;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= photos.length ||
      toIndex >= photos.length
    ) {
      return;
    }
    setSelectedIndex(null);
    setNotice(`Moved photo ${fromIndex + 1} to position ${toIndex + 1}.`);
    onSwapRef.current(fromIndex, toIndex);
  };

  const finishPointer = (event: PointerEvent, cancelled: boolean) => {
    const current = dragRef.current;
    if (!current || event.pointerId !== current.pointerId) return;

    clearLongPress();
    dragRef.current = null;
    detachTouchBlock();

    if (!current.activated) return;

    setDrag(null);
    setDragActive(false);
    suppressClickRef.current = true;
    // Clear suppressClick after the immediate post-pointerup click window so
    // touch browsers that skip synthetic clicks do not swallow the next tap.
    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 100);

    if (cancelled || disabledRef.current) return;
    const over = findSlotIndex(event.clientX, event.clientY);
    if (over !== null) commitSwap(current.fromIndex, over);
  };

  const activateDrag = (clientX: number, clientY: number) => {
    const current = dragRef.current;
    if (!current || current.activated || disabledRef.current) return;

    current.activated = true;
    suppressClickRef.current = true;
    setSelectedIndex(null);

    const slot = slotRefs.current[current.fromIndex];
    const width = slot?.getBoundingClientRect().width ?? 120;
    try {
      slot?.setPointerCapture(current.pointerId);
    } catch {
      // Capture can fail if the pointer already ended.
    }

    setDrag({
      fromIndex: current.fromIndex,
      overIndex: findSlotIndex(clientX, clientY),
      x: clientX,
      y: clientY,
      width,
    });
    setDragActive(true);

    const preventScroll = (touchEvent: TouchEvent) => {
      if (dragRef.current?.activated && touchEvent.cancelable) {
        touchEvent.preventDefault();
      }
    };
    document.addEventListener('touchmove', preventScroll, { passive: false });
    touchBlockRef.current = preventScroll;
  };

  const onPointerDown = (index: number, event: React.PointerEvent<HTMLButtonElement>) => {
    if (!canRearrange || event.button !== 0) return;

    clearLongPress();
    dragRef.current = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      fromIndex: index,
      startX: event.clientX,
      startY: event.clientY,
      activated: false,
    };

    const move = (pointerEvent: PointerEvent) => {
      const current = dragRef.current;
      if (!current || pointerEvent.pointerId !== current.pointerId) return;

      const distance = Math.hypot(
        pointerEvent.clientX - current.startX,
        pointerEvent.clientY - current.startY
      );

      if (!current.activated) {
        if (current.pointerType === 'mouse') {
          if (distance < MOUSE_DRAG_PX) return;
          activateDrag(pointerEvent.clientX, pointerEvent.clientY);
        } else if (distance > TOUCH_SCROLL_CANCEL_PX) {
          clearLongPress();
          dragRef.current = null;
          detachPointerRef.current?.();
          return;
        } else {
          return;
        }
      }

      const over = findSlotIndex(pointerEvent.clientX, pointerEvent.clientY);
      setDrag((prev) =>
        prev
          ? {
              ...prev,
              x: pointerEvent.clientX,
              y: pointerEvent.clientY,
              overIndex: over,
            }
          : prev
      );
    };

    const up = (pointerEvent: PointerEvent) => {
      detachPointerRef.current?.();
      finishPointer(pointerEvent, pointerEvent.type === 'pointercancel');
    };

    const handleBlur = () => {
      const current = dragRef.current;
      detachPointerRef.current?.();
      clearLongPress();
      dragRef.current = null;
      detachTouchBlock();
      if (current?.activated) {
        setDrag(null);
        setDragActive(false);
      }
    };

    const detach = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('blur', handleBlur);
      if (detachPointerRef.current === detach) detachPointerRef.current = null;
    };
    detachPointerRef.current = detach;

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', handleBlur);

    if (event.pointerType !== 'mouse') {
      longPressRef.current = window.setTimeout(() => {
        activateDrag(event.clientX, event.clientY);
      }, LONG_PRESS_MS);
    }
  };

  const handleSelect = (index: number) => {
    if (!canRearrange) return;
    if (selectedIndex === null) {
      setSelectedIndex(index);
      setNotice(`Photo ${index + 1} selected. Choose another position to swap.`);
      return;
    }
    if (selectedIndex === index) {
      setSelectedIndex(null);
      setNotice('Selection cleared.');
      return;
    }
    const fromIndex = selectedIndex;
    setSelectedIndex(null);
    commitSwap(fromIndex, index);
  };

  const handleReset = () => {
    if (!canRearrange || !orderChanged || drag) return;
    setSelectedIndex(null);
    setNotice('Order restored to the original capture sequence.');
    onReset();
  };

  const isStrip = layout.type === 'strip';
  const frameClass =
    variant === 'hunt'
      ? `grid gap-2 p-2 bg-[#3D2314] ${layout.preview.gridClass}`
      : `grid w-full bg-[#3D2314] ${layout.preview.gridClass} ${
          isStrip ? 'gap-2 sm:gap-2.5 p-2 sm:p-2.5' : 'gap-2 sm:gap-3 p-2.5 sm:p-4'
        }`;

  const draggedPhoto = drag ? photos[drag.fromIndex] : null;

  return (
    <div className="w-full flex flex-col gap-3">
      {photos.length > 1 && (
        <p id="arrange-instructions" className="text-xs sm:text-sm text-center font-serif italic text-[#3D2314]/80">
          Press and hold a photo to drag it, or select a photo and choose its new position.
        </p>
      )}

      <div
        className={frameClass}
        role="group"
        aria-label={photos.length > 1 ? 'Arrange your photos' : 'Photo layout'}
      >
        {photos.map((photo, index) => {
          const isSource = drag?.fromIndex === index;
          const isTarget =
            drag !== null && drag.overIndex === index && drag.fromIndex !== index;
          const isSelected = selectedIndex === index;
          const label = !canRearrange
            ? `Photo ${index + 1}`
            : selectedIndex === null
              ? `Photo ${index + 1}. Activate to select it for moving.`
              : selectedIndex === index
                ? `Photo ${index + 1}, selected. Activate to cancel.`
                : `Move photo ${selectedIndex + 1} to position ${index + 1}.`;

          return (
            <div
              key={photo.id}
              data-arrange-slot={index}
              className={`relative aspect-[4/3] overflow-hidden bg-[#2D1B11] ${
                variant === 'booth'
                  ? 'border border-[#EFE6D5]/25 sm:border-2'
                  : 'border-2'
              } ${isTarget ? 'ring-2 ring-[#D97732] shadow-[inset_0_0_0_3px_#D97732]' : ''} ${
                isSelected ? 'ring-2 ring-[#FFE8D1]' : ''
              } transition-[box-shadow] duration-150`}
              style={
                variant === 'hunt'
                  ? { borderColor: accentHex ?? '#3D2314' }
                  : undefined
              }
            >
              {canRearrange ? (
                <button
                  type="button"
                  ref={(node) => {
                    slotRefs.current[index] = node;
                  }}
                  className={`absolute inset-0 z-0 cursor-grab touch-pan-y select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#FFE8D1] ${
                    isSource ? 'cursor-grabbing touch-none opacity-40' : ''
                  } [@media(hover:hover)]:hover:ring-2 [@media(hover:hover)]:hover:ring-inset [@media(hover:hover)]:hover:ring-[#D97732]/80`}
                  style={{ WebkitTouchCallout: 'none' }}
                  aria-pressed={isSelected}
                  aria-describedby="arrange-instructions"
                  aria-label={label}
                  onPointerDown={(event) => onPointerDown(index, event)}
                  onKeyDown={(event) => {
                    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
                      return;
                    }
                    event.preventDefault();
                    const next = neighborIndex(index, event.key, layout.cols, photos.length);
                    slotRefs.current[next]?.focus();
                  }}
                  onClick={() => {
                    if (suppressClickRef.current) {
                      suppressClickRef.current = false;
                      return;
                    }
                    handleSelect(index);
                  }}
                  onContextMenu={(event) => event.preventDefault()}
                  onDragStart={(event) => event.preventDefault()}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.src}
                    alt=""
                    draggable={false}
                    className="w-full h-full object-cover pointer-events-none"
                  />
                </button>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={photo.src}
                  alt={`Photo ${index + 1}`}
                  draggable={false}
                  className="w-full h-full object-cover"
                />
              )}

              <span className="pointer-events-none absolute top-1 left-1 z-10 w-5 h-5 sm:w-6 sm:h-6 bg-[#3D2314]/90 text-[#FFE8D1] text-[9px] sm:text-[10px] font-black flex items-center justify-center rounded-full border border-[#FFE8D1]/40">
                {index + 1}
              </span>

              {onRetake && (
                <button
                  type="button"
                  disabled={disabled || drag !== null}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onRetake(index)}
                  aria-label={`Retake photo ${index + 1}`}
                  className="absolute bottom-1 right-1 z-20 min-h-[28px] px-2 py-1 bg-[#3D2314]/90 hover:bg-[#D97732] text-[#FFE8D1] text-[9px] font-black uppercase tracking-wider rounded-sm border border-[#FFE8D1]/60 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Retake
                </button>
              )}
            </div>
          );
        })}
      </div>

      {photos.length > 1 && (
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            disabled={!canRearrange || !orderChanged || drag !== null}
            className="min-h-[44px] px-4 py-2 bg-[#2D1B11] text-[#FFE8D1] border-2 border-[#FFE8D1]/70 rounded-sm text-xs sm:text-sm font-black uppercase tracking-wider cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            Reset Order
          </button>
          <p role="status" className="min-h-[1.25rem] text-xs text-center font-serif italic text-[#D97732]">
            {notice ?? (orderChanged ? 'Arrangement updated.' : '')}
          </p>
        </div>
      )}

      {drag && draggedPhoto && (
        <div
          className="fixed z-[80] pointer-events-none overflow-hidden rounded-sm border-2 border-[#D97732] shadow-[4px_4px_0_0_#3D2314]"
          style={{
            width: drag.width,
            height: drag.width * 0.75,
            left: drag.x,
            top: drag.y,
            transform: 'translate(-50%, -58%)',
          }}
          aria-hidden="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={draggedPhoto.src} alt="" draggable={false} className="w-full h-full object-cover" />
        </div>
      )}
    </div>
  );
}
