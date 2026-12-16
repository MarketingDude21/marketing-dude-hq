// The video service refuses any video larger than a 1080p frame on this plan
// ("Exceeded maximum output resolution of '1080'"). Measured 2026-12-16:
// 1080x1920 and 1920x1080 are accepted, 1500x2000 and 1080x2400 are refused.
// Every video is fitted inside that frame, keeping its shape.
export const REEL_MAX_LONG_SIDE = 1920;
export const REEL_MAX_SHORT_SIDE = 1080;

/** The frame a Reel is made at: the source's shape, in even pixels, never larger than 1080p. */
export function reelOutputSize(widthPx: number, heightPx: number): { width: number; height: number } {
  if (!(widthPx > 0) || !(heightPx > 0)) return { width: 1080, height: 1920 };
  const long = Math.max(widthPx, heightPx);
  const short = Math.min(widthPx, heightPx);
  const scale = Math.min(1, REEL_MAX_LONG_SIDE / long, REEL_MAX_SHORT_SIDE / short);
  // Rounded down to even pixels (the video format needs even sizes) so the
  // result can never land above the limit.
  const even = (n: number) => Math.max(2, Math.floor((n * scale) / 2) * 2);
  return { width: even(widthPx), height: even(heightPx) };
}
