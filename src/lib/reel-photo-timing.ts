export const DEFAULT_PHOTO_DURATION_SEC = 5;
export const MIN_PHOTO_DURATION_SEC = 5;
export const MAX_PHOTO_DURATION_SEC = 15;

export function photoDurationSeconds(value: number): number {
  return Number.isFinite(value)
    ? Math.min(MAX_PHOTO_DURATION_SEC, Math.max(MIN_PHOTO_DURATION_SEC, value))
    : DEFAULT_PHOTO_DURATION_SEC;
}