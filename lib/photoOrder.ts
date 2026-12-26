/**
 * In-memory photo arrangement helpers.
 * Photo ids stay stable across swaps. Image bytes are never rewritten here.
 */

export interface ArrangedPhoto {
  id: string;
  src: string;
}

let fallbackCounter = 0;

export function createPhotoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  fallbackCounter += 1;
  return `photo-${Date.now()}-${fallbackCounter}`;
}

export function swapPhotos<T>(photos: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= photos.length ||
    toIndex >= photos.length
  ) {
    return photos.slice();
  }

  const next = photos.slice();
  const from = next[fromIndex];
  const to = next[toIndex];
  next[fromIndex] = to;
  next[toIndex] = from;
  return next;
}

export function isOriginalOrder(
  photos: readonly ({ id: string } | null)[],
  originalIds: readonly string[]
): boolean {
  if (photos.length !== originalIds.length) return false;
  return photos.every((photo, index) => photo?.id === originalIds[index]);
}

/**
 * Rebuild slot order from capture-time ids.
 * Returns the current list unchanged if that would drop, duplicate, or invent a photo.
 */
export function restoreOriginalOrder<T extends { id: string }>(
  photos: readonly T[],
  originalIds: readonly string[]
): T[];
export function restoreOriginalOrder<T extends { id: string }>(
  photos: readonly (T | null)[],
  originalIds: readonly string[]
): (T | null)[];
export function restoreOriginalOrder<T extends { id: string }>(
  photos: readonly (T | null)[],
  originalIds: readonly string[]
): (T | null)[] {
  if (photos.length !== originalIds.length) return photos.slice();

  const byId = new Map<string, T>();
  for (const photo of photos) {
    if (!photo || byId.has(photo.id)) return photos.slice();
    byId.set(photo.id, photo);
  }

  const restored: T[] = [];
  for (const id of originalIds) {
    const photo = byId.get(id);
    if (!photo) return photos.slice();
    restored.push(photo);
    byId.delete(id);
  }

  if (byId.size !== 0) return photos.slice();
  return restored;
}

/**
 * Put a new capture into one slot.
 * A retake keeps that photo's place in the original capture sequence.
 */
export function replacePhotoKeepingCaptureOrder(
  photos: readonly (ArrangedPhoto | null)[],
  originalIds: readonly string[],
  slotIndex: number,
  nextSrc: string
): { photos: (ArrangedPhoto | null)[]; originalIds: string[] } | null {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= photos.length) {
    return null;
  }
  if (!nextSrc) return null;

  const previous = photos[slotIndex];
  const nextPhoto: ArrangedPhoto = { id: createPhotoId(), src: nextSrc };
  const nextPhotos = photos.slice();
  nextPhotos[slotIndex] = nextPhoto;

  if (!previous) {
    return { photos: nextPhotos, originalIds: [...originalIds, nextPhoto.id] };
  }

  let replaced = false;
  const nextOriginal = originalIds.map((id) => {
    if (id !== previous.id) return id;
    replaced = true;
    return nextPhoto.id;
  });

  if (!replaced) return null;
  return { photos: nextPhotos, originalIds: nextOriginal };
}

/** Slot order as image sources, or null when a photo is missing or duplicated. */
export function orderedSources(
  photos: readonly ({ id: string; src: string } | null)[]
): string[] | null {
  if (photos.length === 0) return null;

  const sources: string[] = [];
  const seen = new Set<string>();

  for (const photo of photos) {
    if (!photo || !photo.id || !photo.src || seen.has(photo.id)) return null;
    seen.add(photo.id);
    sources.push(photo.src);
  }

  return sources;
}
