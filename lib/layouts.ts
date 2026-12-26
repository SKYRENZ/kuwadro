/**
 * Shared layout configuration — single source of truth for layout selection,
 * capture sessions, frame previews, and print composition.
 */

export type LayoutId =
  | 'solo'
  | '2-picture'
  | '4-picture'
  | 'strip'
  | 'strip-4'
  | 'strip-h-3'
  | 'grid-6'
  | 'mosaic';

export type LayoutType = 'single' | 'grid' | 'strip';
export type LayoutOrientation = 'portrait' | 'landscape' | 'square';

export interface LayoutConfig {
  id: LayoutId;
  name: string;
  shortLabel?: string;
  count: number;
  type: LayoutType;
  orientation: LayoutOrientation;
  cols: number;
  rows: number;
  locked: boolean;
  preview: {
    /** Tailwind aspect class for selector cards */
    cardAspectClass: string;
    /** Tailwind grid class for slot previews */
    gridClass: string;
    /** Width/height hint for compact sidebar/mini previews */
    maxWidthClass: string;
  };
  export: {
    photoWidth: number;
    photoHeight: number;
    padding: number;
    spacing: number;
    bottomReserved: number;
    backgroundColor: string;
    borderColor?: string;
    slotBorderWidth?: number;
  };
}

export const LAYOUTS: ReadonlyArray<LayoutConfig> = [
  {
    id: 'solo',
    name: 'Solo',
    count: 1,
    type: 'single',
    orientation: 'landscape',
    cols: 1,
    rows: 1,
    locked: false,
    preview: {
      cardAspectClass: 'aspect-[4/3]',
      gridClass: 'grid-cols-1 grid-rows-1',
      maxWidthClass: 'max-w-[260px]',
    },
    export: {
      photoWidth: 800,
      photoHeight: 600,
      padding: 40,
      spacing: 30,
      bottomReserved: 120,
      backgroundColor: '#FFE8D1',
    },
  },
  {
    id: '2-picture',
    name: 'Duo',
    count: 2,
    type: 'grid',
    orientation: 'landscape',
    cols: 2,
    rows: 1,
    locked: false,
    preview: {
      cardAspectClass: 'aspect-[4/3]',
      gridClass: 'grid-cols-2 grid-rows-1',
      maxWidthClass: 'max-w-[320px]',
    },
    export: {
      photoWidth: 800,
      photoHeight: 600,
      padding: 40,
      spacing: 30,
      bottomReserved: 120,
      backgroundColor: '#FFE8D1',
    },
  },
  {
    id: '4-picture',
    name: 'Quad',
    count: 4,
    type: 'grid',
    orientation: 'landscape',
    cols: 2,
    rows: 2,
    locked: false,
    preview: {
      cardAspectClass: 'aspect-[4/3]',
      gridClass: 'grid-cols-2 grid-rows-2',
      maxWidthClass: 'max-w-[320px]',
    },
    export: {
      photoWidth: 800,
      photoHeight: 600,
      padding: 40,
      spacing: 30,
      bottomReserved: 120,
      backgroundColor: '#FFE8D1',
    },
  },
  {
    id: 'strip',
    name: 'Strip 3',
    shortLabel: 'Vertical Strip',
    count: 3,
    type: 'strip',
    orientation: 'portrait',
    cols: 1,
    rows: 3,
    locked: false,
    preview: {
      cardAspectClass: 'aspect-[2/3]',
      gridClass: 'grid-cols-1 grid-rows-3',
      maxWidthClass: 'max-w-[200px]',
    },
    export: {
      photoWidth: 640,
      photoHeight: 480,
      padding: 36,
      spacing: 24,
      bottomReserved: 120,
      backgroundColor: '#FFE8D1',
      borderColor: '#3D2314',
      slotBorderWidth: 4,
    },
  },
  {
    id: 'strip-4',
    name: 'Strip 4',
    shortLabel: 'Vertical Strip',
    count: 4,
    type: 'strip',
    orientation: 'portrait',
    cols: 1,
    rows: 4,
    locked: false,
    preview: {
      cardAspectClass: 'aspect-[1/2]',
      gridClass: 'grid-cols-1 grid-rows-4',
      maxWidthClass: 'max-w-[180px]',
    },
    export: {
      photoWidth: 600,
      photoHeight: 450,
      padding: 32,
      spacing: 20,
      bottomReserved: 112,
      backgroundColor: '#FFE8D1',
      borderColor: '#3D2314',
      slotBorderWidth: 4,
    },
  },
  {
    id: 'strip-h-3',
    name: 'Wide Strip 3',
    shortLabel: 'Horizontal Strip',
    count: 3,
    type: 'strip',
    orientation: 'landscape',
    cols: 3,
    rows: 1,
    locked: false,
    preview: {
      cardAspectClass: 'aspect-[16/7]',
      gridClass: 'grid-cols-3 grid-rows-1',
      maxWidthClass: 'max-w-full',
    },
    export: {
      photoWidth: 640,
      photoHeight: 480,
      padding: 36,
      spacing: 24,
      bottomReserved: 116,
      backgroundColor: '#FFE8D1',
      borderColor: '#3D2314',
      slotBorderWidth: 4,
    },
  },
  {
    id: 'grid-6',
    name: 'Classic 6',
    count: 6,
    type: 'grid',
    orientation: 'landscape',
    cols: 3,
    rows: 2,
    locked: true,
    preview: {
      cardAspectClass: 'aspect-[4/3]',
      gridClass: 'grid-cols-3 grid-rows-2',
      maxWidthClass: 'max-w-[360px]',
    },
    export: {
      photoWidth: 640,
      photoHeight: 480,
      padding: 36,
      spacing: 24,
      bottomReserved: 120,
      backgroundColor: '#FFE8D1',
    },
  },
  {
    id: 'mosaic',
    name: 'Mosaic 9',
    shortLabel: '3×3 Grid',
    count: 9,
    type: 'grid',
    orientation: 'square',
    cols: 3,
    rows: 3,
    locked: false,
    preview: {
      cardAspectClass: 'aspect-square',
      gridClass: 'grid-cols-3 grid-rows-3',
      maxWidthClass: 'max-w-[360px]',
    },
    export: {
      photoWidth: 460,
      photoHeight: 460,
      padding: 36,
      spacing: 18,
      bottomReserved: 120,
      backgroundColor: '#FFE8D1',
    },
  },
];

export const DEFAULT_LAYOUT: LayoutConfig = LAYOUTS[0];

export function getLayoutById(id: string | null | undefined): LayoutConfig {
  if (!id) return DEFAULT_LAYOUT;
  const found = LAYOUTS.find((l) => l.id === id);
  if (!found || found.locked) return DEFAULT_LAYOUT;
  return found;
}

export function getExportDimensions(layout: LayoutConfig): {
  width: number;
  height: number;
} {
  const { photoWidth, photoHeight, padding, spacing, bottomReserved } =
    layout.export;
  const width =
    photoWidth * layout.cols + spacing * (layout.cols - 1) + padding * 2;
  const height =
    photoHeight * layout.rows +
    spacing * (layout.rows - 1) +
    padding +
    bottomReserved;
  return { width, height };
}
